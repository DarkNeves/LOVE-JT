// Exercise the real Agenda component with cached/inactive tab locations and history.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, require) {
  const source = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(source, { exports, require, Date, URLSearchParams });
  return exports;
}
const dates = load('src/utils/date.ts', name => { throw new Error(name); });
const emptyBuckets = () => Object.fromEntries(['all', 'mine', 'couple', 'important', 'routines', 'special', 'goals', 'completed', 'list', 'default']
  .map(key => [key, []]));
function fixture(state, initiallyActive = true) {
  let active = initiallyActive, cursor = 0, dirty = false, output;
  const cells = [], effects = [], navigations = [];
  const home = { pathname: '/app/home', search: '', hash: '', state: null, key: 'home' };
  const initial = { pathname: '/app/agenda', search: '?event=event-id', hash: '#day', state, key: 'agenda' };
  const records = [home, initial];
  let index = initiallyActive ? 1 : 0, location = initial, sequence = 0;
  const navigate = (to, options) => {
    navigations.push({ to, options });
    if (typeof to === 'number') {
      index += to;
      assert.equal(records[index].pathname, '/app/home');
      active = false;
      // An inactive tab keeps its own stale location, like AppShell's cache.
    } else {
      location = { ...to, state: options.state, key: `replace:${++sequence}` };
      if (options.replace) records[index] = location;
      else { records.splice(index + 1); records.push(location); index++; }
    }
    dirty = true;
  };
  const react = {
    useState(initial) {
      const i = cursor++;
      if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], value => {
        const next = typeof value === 'function' ? value(cells[i]) : value;
        if (next !== cells[i]) { cells[i] = next; dirty = true; }
      }];
    },
    useRef(value) { return cells[cursor++] ??= { current: value }; },
    useMemo(callback) { cursor++; return callback(); },
    useCallback(callback) { cursor++; return callback; },
    useEffect(callback, dependencies) {
      const i = cursor++, previous = cells[i];
      if (!previous || dependencies.some((value, j) => value !== previous[j])) {
        cells[i] = dependencies;
        effects.push(callback);
      }
    },
  };
  const jsx = (type, props) => ({ type, props });
  react.useLayoutEffect = react.useEffect;
  const dependencies = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-router-dom': { useLocation: () => location, useNavigate: () => navigate },
    '../../services/AppServicesProvider': { useAppServices: () => ({ calendar: {} }) },
    '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ userId: 'self' }) },
    '../../utils/date': dates,
    '../../utils/sessionDataCache': { readSessionData: () => ({ hit: true, value: [] }) },
    './agendaData': { agendaEventCacheKey: () => 'agenda',
      createAgendaPrimaryDataWindow: () => ({ start: new Date(2026, 0, 1), end: new Date(2027, 0, 1) }) },
    './useAgendaReminders': { useAgendaReminders: () => ({ status: 'unavailable' }) },
    './useAgendaMemories': { useAgendaMemories: () => ({ items: [], status: 'ready', refresh() {} }) },
    './agendaDomainSelectors': { groupAgendaMemories: () => new Map(), deriveAgendaSpecialDates: () => [], filterAgendaSpecialDates: () => [] },
    './agendaFilters': { bucketAgendaOccurrences: emptyBuckets,
      bucketUpcomingSummaryOccurrences: () => ({ list: emptyBuckets(), default: emptyBuckets() }) },
    './agendaOccurrenceSelectors': { deriveBoundedAgendaListOccurrences: () => [] },
    '../../utils/eventRecurrence': { expandCalendarEventOccurrences: () => [] },
  };
  const { AgendaPage } = load('src/features/agenda/AgendaPage.tsx', name => dependencies[name]
    ?? new Proxy({}, { get: (_, key) => String(key) }));
  const render = (replayEffects = false) => {
    let attempts = 0;
    do {
      assert.ok(++attempts < 20, 'No Agenda navigation/render loop');
      dirty = false; cursor = 0;
      output = AgendaPage({ active });
      for (const run of effects.splice(0)) { run(); if (replayEffects) run(); }
    } while (dirty);
  };
  function find(type) {
    let found;
    function visit(node) {
      if (!node?.props) return;
      if (node.type === type) found = node;
      for (const child of [node.props.children].flat(2)) visit(child);
    }
    visit(output); assert.ok(found, `${type} exists`); return found;
  }
  return { render, records, navigations, find,
    index: () => index,
    nativeBack() { index--; active = false; render(); },
    normalEntry() { active = true; location = { ...initial, state: null, search: '', hash: '', key: 'tab-entry' }; render(); },
    leaveTab() { active = false; render(); },
  };
}

const homeEntry = fixture({ agendaOrigin: 'home', agendaDate: '2026-10-05', agendaMode: 'day', preserved: 'value' });
homeEntry.render(true); // StrictMode/effect replay must consume once.
assert.equal(homeEntry.records.length, 2, 'Consume parameters by replacement, never append Agenda');
assert.equal(homeEntry.navigations.length, 1, 'No duplicate navigation when effects replay');
assert.equal(homeEntry.records[1].state.agendaOrigin, 'home');
assert.equal(homeEntry.records[1].state.preserved, 'value');
assert.equal(homeEntry.records[1].state.agendaMode, undefined);
assert.equal(homeEntry.records[1].search, '?event=event-id');
assert.equal(homeEntry.records[1].hash, '#day');
assert.equal(homeEntry.find('AgendaShell').props.mode, 'day');
assert.equal(homeEntry.find('AgendaDayView').props.date, '2026-10-05');
homeEntry.find('AgendaShell').props.onBack(); homeEntry.render();
assert.equal(homeEntry.index(), 0, 'Internal back traverses directly to Home');
assert.equal(homeEntry.navigations.length, 2, 'Inactive cached Agenda never navigates back into itself');
homeEntry.normalEntry();
assert.equal(homeEntry.find('AgendaShell').props.onBack, undefined, 'Normal tab entry never inherits Home origin');

const cached = fixture({ agendaOrigin: 'home', agendaDate: '2026-10-05', agendaMode: 'day', openComposer: true }, false);
cached.render();
assert.equal(cached.navigations.length, 0, 'Stale inactive instructions cannot replace the Home history entry');
assert.equal(cached.find('EventComposerModal').props.isOpen, false);
assert.equal(cached.find('Modal').props.isOpen, false);
assert.equal(cached.records[0].pathname, '/app/home');

const nativeEntry = fixture({ agendaOrigin: 'home', agendaDate: '2026-10-05', agendaMode: 'day' });
nativeEntry.render(); nativeEntry.nativeBack();
assert.equal(nativeEntry.index(), 0, 'System/browser back traverses directly to Home');
assert.equal(nativeEntry.navigations.length, 1, 'No navigation is issued after native back');
assert.equal(nativeEntry.find('AgendaShell').props.onBack, undefined, 'Inactive Agenda has no active Home origin');

const { MainTabPage } = load('src/layouts/MainTabPage.tsx', name => name === 'react/jsx-runtime'
  ? { jsx: (type, props) => ({ type, props }) }
  : new Proxy({}, { get: (_, key) => String(key) }));
assert.equal(MainTabPage({ path: '/app/agenda', homeReady: false, active: false }).props.active, false);

const selected = { id: 'event-id', title: 'Encontro', start_time: '2026-10-05T12:00:00Z', start_timezone: 'UTC' };
const eventEntry = fixture({ agendaOrigin: 'home', agendaDate: '2026-10-05', agendaMode: 'day', openAgendaEvent: selected });
eventEntry.render();
assert.equal(eventEntry.find('Modal').props.isOpen, true, 'Requested event remains open after consuming route state');
assert.equal(eventEntry.find('Modal').props.title, 'Encontro');
assert.equal(eventEntry.records[1].state.agendaOrigin, 'home');
const weekEntry = fixture({ agendaMode: 'month', agendaDate: '2026-01-05' });
weekEntry.render();
weekEntry.find('CalendarMonth').props.onSelectDate('2026-01-05'); weekEntry.render();
weekEntry.find('AgendaShell').props.onModeChange('week'); weekEntry.render();
assert.equal(dates.localDateInputValue(weekEntry.find('AgendaWeekView').props.anchorDate), dates.localDateInputValue(new Date()),
  'Opening Semana resets a stale month/selection to today');
weekEntry.find('AgendaWeekView').props.onSelectDay('2026-01-05'); weekEntry.render();
assert.equal(weekEntry.find('AgendaDayView').props.date, '2026-01-05', 'Explicit timeline day navigation is preserved');
const cachedWeek = fixture({ agendaMode: 'week', agendaDate: '2026-01-05' });
cachedWeek.render();
assert.equal(dates.localDateInputValue(cachedWeek.find('AgendaWeekView').props.anchorDate), '2026-01-05', 'Explicit date links are preserved');
cachedWeek.leaveTab(); cachedWeek.normalEntry();
assert.equal(dates.localDateInputValue(cachedWeek.find('AgendaWeekView').props.anchorDate), dates.localDateInputValue(new Date()),
  'Returning to a cached week uses today, not its old cursor');
console.log('Home → Agenda: one-shot parameters, origin, inactive cache, event/date/mode and direct Home back passed.');
