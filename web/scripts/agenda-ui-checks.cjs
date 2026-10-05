// Offline checks of the real Agenda components; no account, network or backend.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
let instant = new Date(2026, 9, 7, 14, 25).getTime();
class Clock extends Date { constructor(...args) { super(...(args.length ? args : [instant])); } static now() { return instant; } }
const jsx = (type, props) => ({ type, props });
const runtime = { jsx, jsxs: jsx, Fragment: 'fragment' };
const icons = new Proxy({}, { get: (_, key) => String(key) });
function load(file, dependencies = {}, globals = {}) {
  const source = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, Date: Clock, Intl, ...globals, require(name) {
    if (name === 'react/jsx-runtime') return runtime;
    if (name === 'lucide-react') return icons;
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } });
  return exports;
}
const dates = load('src/utils/date.ts');
const calendar = load('src/utils/calendarEvent.ts');
const layout = load('src/features/agenda/agendaTimelineLayout.ts', { '../../utils/date': dates, '../../utils/calendarEvent': calendar });
const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node && typeof node === 'object'
  ? [node, ...nodes(node.props?.children)] : [];
function fixture() {
  const cells = [], effects = [], frames = new Map(), listeners = new Map(); let cursor = 0, dirty = false, sequence = 0;
  const react = {
    memo: fn => fn, useMemo: fn => { cursor++; return fn(); },
    useRef: value => cells[cursor++] ??= { current: value },
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], value => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; dirty = true; }]; },
    useEffect(fn, deps) { const i = cursor++, previous = cells[i];
      if (!previous || deps.some((v, j) => v !== previous.deps[j])) { previous?.cleanup?.();
        const cell = cells[i] = { deps }; effects.push(() => { cell.cleanup = fn(); }); } },
  };
  react.useLayoutEffect = react.useEffect;
  const target = { addEventListener: (type, fn) => listeners.set(type, fn), removeEventListener: type => listeners.delete(type) };
  const window = { ...target, requestAnimationFrame(fn) { frames.set(++sequence, fn); return sequence; },
    cancelAnimationFrame(id) { frames.delete(id); }, setTimeout: () => ++sequence, clearTimeout() {}, setInterval: () => ++sequence, clearInterval() {} };
  const document = { ...target, visibilityState: 'visible' };
  let output;
  return { react, globals: { window, document }, frames, listeners,
    render(fn, props, attach = () => {}) { let attempts = 0;
      do { assert.ok(++attempts < 10); cursor = 0; dirty = false; output = fn(props); attach(output);
        effects.splice(0).forEach(run => run()); } while (dirty); return output; },
  };
}

const event = { id: 'event', occurrence_id: 'event:1', title: 'Um encontro', scope: 'couple', category_id: 'general',
  status: 'scheduled', all_day: false, start_time: '2026-10-07T14:00:00Z', end_time: '2026-10-07T16:00:00Z',
  start_timezone: 'UTC', end_timezone: 'UTC', recurrence: null };
const f = fixture();
class Element { offsetWidth = 57; }
const scroll = { clientHeight: 0, scrollHeight: 1500, clientWidth: 390, scrollWidth: 820, scrollTop: 0, scrollLeft: 0, style: {} };
const timeline = load('src/features/agenda/AgendaTimelineViews.tsx', { react: f.react, '../../utils/date': dates,
  './AgendaEventVisual': { eventCategoryDetails: () => ({ Icon: 'category', color: 'blue' }) }, './agendaTimelineLayout': layout,
}, { ...f.globals, HTMLElement: Element });
const attach = tree => { for (const node of nodes(tree)) {
  if (!node.props?.ref) continue;
  if (node.props.className?.endsWith('__scroll')) node.props.ref.current = scroll;
} };
let tree = f.render(timeline.AgendaDayView, { active: true, date: '2026-10-07', events: [event], onOpenEvent() {} }, attach);
const canvas = nodes(tree).find(n => n.props?.className === 'agenda-day-view__timeline');
const line = nodes(canvas).find(n => n.props?.className === 'agenda-current-time');
assert.ok([canvas.props.children].flat().includes(line), 'Current-time marker is outside the clipped event lane');
assert.equal(line.props.style.top, 12 + (14 * 60 + 25) / 60 * 62);
scroll.clientHeight = 400; for (const fn of f.frames.values()) fn(); f.frames.clear();
assert.ok(Math.abs(scroll.scrollTop - (line.props.style.top - 400 / 3)) < 0.01, 'Next-frame sizing places current time in view');
const block = nodes(tree).find(n => typeof n.type === 'function' && n.props?.position);
const renderedBlock = block.type(block.props);
assert.equal(renderedBlock.props.style['--agenda-event-height'], '124px', 'Two-hour day event retains its temporal height');
assert.equal(renderedBlock.props.style['--agenda-event-top'], '880px', 'Event time position is unchanged');
instant += 60_000; f.listeners.get('focus')();
tree = f.render(timeline.AgendaDayView, { active: true, date: '2026-10-07', events: [event], onOpenEvent() {} }, attach);
assert.match(nodes(tree).find(n => n.props?.className === 'agenda-current-time').props['aria-label'], /14:26/);

const w = fixture();
const weekly = load('src/features/agenda/AgendaTimelineViews.tsx', { react: w.react, '../../utils/date': dates,
  './AgendaEventVisual': { eventCategoryDetails: () => ({ Icon: 'category', color: 'blue' }) }, './agendaTimelineLayout': layout,
}, { ...w.globals, HTMLElement: Element });
const weekProps = { active: true, anchorDate: new Clock(), events: [event], onOpenEvent() {}, onSelectDay() {} };
const attachWeek = output => { attach(output); for (const n of nodes(output)) {
  if (!n.props?.ref) continue;
  if (n.props['aria-current'] === 'date') n.props.ref.current = { offsetLeft: 257, parentElement: { firstElementChild: new Element() } };
  if (n.props.className === 'agenda-week-view__time-grid') n.props.ref.current = { offsetTop: 58 };
} };
tree = w.render(weekly.AgendaWeekView, weekProps, attachWeek);
assert.equal(scroll.scrollLeft, 200, 'Weekly viewport begins at today after the sticky hour axis');
const weekBlock = nodes(tree).find(n => typeof n.type === 'function' && n.props?.position);
assert.equal(weekBlock.type(weekBlock.props).props.style['--agenda-event-height'], '108px');
w.render(weekly.AgendaWeekView, { ...weekProps, active: false }, attachWeek);
scroll.scrollLeft = 0; scroll.scrollTop = 0;
w.render(weekly.AgendaWeekView, weekProps, attachWeek);
assert.equal(scroll.scrollLeft, 200, 'Reactivating a cached timeline refocuses today');
scroll.scrollLeft = 73;
w.render(weekly.AgendaWeekView, { ...weekProps, anchorDate: new Clock(2026, 8, 28, 12) }, attachWeek);
assert.equal(scroll.scrollLeft, 73, 'Previous week navigation is not forced back to today');

const p = fixture(), changes = [], closed = [];
const picker = load('src/features/agenda/EventDateTimePicker.tsx', { react: p.react, '../../utils/date': dates,
  '../../components/common/LoveDatePicker': { LoveDatePicker: 'calendar' } }, p.globals);
const pickerProps = { mode: 'time', date: '2026-10-07', time: '18:35', onDateChange() {},
  onTimeChange: value => changes.push(value), onClose: () => closed.push(true) };
tree = p.render(picker.EventDateTimePicker, pickerProps);
nodes(tree).find(n => n.props?.['aria-label'] === '21 horas').props.onClick();
tree = p.render(picker.EventDateTimePicker, pickerProps);
nodes(tree).find(n => n.props?.['aria-label'] === '40 minutos').props.onClick();
tree = p.render(picker.EventDateTimePicker, pickerProps);
assert.equal(changes.length, 0, 'Hour/minute selection stays a draft until Concluir');
nodes(tree).find(n => n.props?.className === 'event-picker__done').props.onClick();
assert.deepEqual(changes, ['21:40']); assert.equal(closed.length, 1);

const c = fixture();
const composer = load('src/features/agenda/EventComposerModal.tsx', { react: c.react, '../../utils/date': dates,
  '../../utils/calendarEvent': calendar, '../../utils/homeActivity': { markHomeActivity() {} },
  '../../components/common/Button': { Button: 'button' }, '../../components/common/Modal': { Modal: 'modal' },
  '../../components/common/BottomSheet': { BottomSheet: 'sheet' }, './EventDateTimePicker': { EventDateTimePicker: 'picker' },
  '../../services/AppServicesProvider': { useAppServices: () => ({ calendar: {} }) },
  '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ room: { room_id: 'ROOM' }, userId: 'self' }) },
}, c.globals);
const composerProps = { isOpen: true, reminders: { status: 'unavailable' }, onClose() {}, event: { ...event,
  recurrence: { frequency: 'monthly', interval: 1, weekdays: [], until: '2026-11-07T14:00:00Z', count: null, rule: null } } };
tree = c.render(composer.EventComposerModal, composerProps);
for (let index = 0; index < 5; index++) {
  const fields = nodes(tree).filter(n => n.props?.className === 'event-picker-trigger');
  assert.equal(fields.length, 5, 'Start/end date/time and recurrence date share the picker');
  fields[index].props.onClick(); tree = c.render(composer.EventComposerModal, composerProps);
  assert.equal(nodes(tree).find(n => n.type === 'modal').props.overlay, undefined, 'No centered local picker remains');
  const sheet = nodes(tree).find(n => n.type === 'sheet'); assert.equal(sheet.props.isOpen, true);
  assert.equal(sheet.props.className, 'event-date-time-sheet');
  assert.equal(nodes(tree).find(n => n.type === 'form').props.inert, true);
  sheet.props.onClose(); tree = c.render(composer.EventComposerModal, composerProps);
  assert.equal(nodes(tree).find(n => n.type === 'sheet').props.isOpen, false, 'Closing the picker keeps the compositor open');
  assert.equal(nodes(tree).find(n => n.type === 'modal').props.isOpen, true);
}
const { ContentSkeleton } = load('src/components/common/ContentSkeleton.tsx');
assert.equal(nodes(ContentSkeleton({ variant: 'memories' })).filter(n => n.props?.className === 'skeleton-panel skeleton-memory-card').length, 3);
console.log('PASS: memory skeleton, current-time marker/clock/scroll, event geometry, all five sheet fields and explicit time confirmation');
