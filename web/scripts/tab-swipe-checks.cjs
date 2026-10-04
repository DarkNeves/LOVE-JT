// Execute the actual AppShell/guard with simulated hooks, DOM and touch/pointer
// streams, including native pointer cancellation. No browser, network or timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const { execFileSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const tabs = ['/app/home', '/app/memories', '/app/agenda', '/app/profile'].map((path) => ({ path }));

function load(source, globals, dependencies = {}) {
  const code = ts.transpileModule(source, { compilerOptions: {
    module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX
  } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: (name) => {
    assert.ok(name in dependencies, `Unexpected import: ${name}`);
    return dependencies[name];
  }, ...globals });
  return exports;
}

class Element {
  isConnected = true;
  clientWidth = 360;
  scrollWidth = 360;
  clientHeight = 720;
  scrollHeight = 720;
  scrollTop = 0;
  style = { transform: '', removeProperty(key) { delete this[key]; } };
  classes = new Set();
  classList = {
    add: (...values) => values.forEach((value) => this.classes.add(value)),
    remove: (...values) => values.forEach((value) => this.classes.delete(value)),
    contains: (value) => this.classes.has(value),
    toggle: (value, active) => active ? this.classes.add(value) : this.classes.delete(value)
  };
  listeners = new Map();
  captures = new Set();
  constructor(parentElement = null) { this.parentElement = parentElement; }
  contains(element) { return element === this || Boolean(element?.parentElement && this.contains(element.parentElement)); }
  closest(selector) {
    if (this.custom && selector.includes('[data-custom-pinch="true"]')) return this;
    if (this.interactive && selector.includes('button')) return this;
    return this.parentElement?.closest(selector) ?? null;
  }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  getBoundingClientRect() { return { width: this.clientWidth }; }
  addEventListener(type, handler, options = {}) {
    const entries = this.listeners.get(type) ?? [];
    entries.push({ handler, capture: options === true || Boolean(options.capture), passive: Boolean(options.passive) });
    this.listeners.set(type, entries);
  }
  removeEventListener(type, handler) { this.listeners.set(type, (this.listeners.get(type) ?? []).filter((entry) => entry.handler !== handler)); }
  emit(type, event) {
    const entries = [...this.listeners.get(type) ?? []].sort((a, b) => Number(b.capture) - Number(a.capture));
    for (const entry of entries) {
      if (!(this.listeners.get(type) ?? []).includes(entry)) continue;
      const preventDefault = event.preventDefault;
      event.preventDefault = () => { assert.equal(entry.passive, false, 'Cannot retain a pan with a passive listener'); preventDefault.call(event); };
      entry.handler(event);
      event.preventDefault = preventDefault;
    }
  }
}

function fixture({ pathname = '/app/memories', android = true, reduced = false, source = read('src/layouts/AppShell.tsx') } = {}) {
  let location = { pathname, search: '', hash: '', state: null, key: 'initial' };
  let locationContext = { location, navigationType: 'POP' };
  const cells = [];
  let cursor = 0;
  let dirty = false;
  let output;
  let mainNode;
  let stageNode;
  let navNode;
  let routeSequence = 0;
  let id = 0;
  const effects = [];
  const cleanups = new Map();
  const frames = new Map();
  const timers = new Map();
  const navigations = [];
  const slots = new Map();
  const main = new Element();
  const stage = new Element(main);
  const target = new Element(main); target.overflowX = 'hidden'; // nested card pan arbitration
  const document = new Element();
  document.documentElement = new Element();
  document.body = new Element();
  document.scrollingElement = new Element();
  document.querySelector = () => null;
  const window = new Element();
  Object.assign(window, {
    scrollY: 0, innerWidth: 360, history: { scrollRestoration: 'auto' },
    requestAnimationFrame: (callback) => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout: (callback, delay) => { timers.set(++id, { callback, delay }); return id; },
    clearTimeout: (key) => timers.delete(key),
    scrollTo: ({ top }) => { window.scrollY = top; },
    getComputedStyle: (element) => ({ overflowX: element.overflowX ?? 'visible', overflowY: 'visible', touchAction: 'auto', transform: element.style.transform || 'none' }),
    matchMedia: (query) => ({ matches: query.includes('coarse') ? android : reduced, addEventListener() {}, removeEventListener() {} })
  });
  const navigate = (to) => {
    assert.equal(typeof to, 'string');
    navigations.push(to);
    location = { pathname: to, search: '', hash: '', state: null, key: `route:${++routeSequence}` };
    locationContext = { location, navigationType: 'PUSH' };
    // Deliberately defer the render: duplicate completion must not navigate twice.
    dirty = true;
  };
  const effect = (callback, dependencies) => {
    const index = cursor++;
    const previous = cells[index];
    if (!previous || dependencies.some((value, position) => value !== previous[position])) {
      cells[index] = dependencies;
      effects.push(() => { cleanups.get(index)?.(); cleanups.set(index, callback()); });
    }
  };
  const react = {
    useState: (initial) => {
      const index = cursor++;
      if (!(index in cells)) cells[index] = typeof initial === 'function' ? initial() : initial;
      return [cells[index], (value) => {
        const next = typeof value === 'function' ? value(cells[index]) : value;
        if (next !== cells[index]) { cells[index] = next; dirty = true; }
      }];
    },
    useRef: (initial) => { const index = cursor++; return cells[index] ??= { current: initial }; },
    useContext: () => locationContext,
    useCallback: (callback, dependencies) => {
      const index = cursor++;
      const previous = cells[index];
      if (!previous || dependencies.some((value, position) => value !== previous.dependencies[position])) cells[index] = { callback, dependencies };
      return cells[index].callback;
    },
    useEffect: effect, useLayoutEffect: effect
  };
  const jsx = (type, props, key) => ({ type, props, key });
  const dependencies = {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-router-dom': { Outlet: 'outlet', UNSAFE_LocationContext: { Provider: 'location-provider' }, useLocation: () => location, useNavigate: () => navigate },
    '../components/navigation/BottomNavigation': { BottomNavigation: 'bottom-nav' },
    '../components/navigation/mainTabs': { MAIN_TABS: tabs },
    './MainTabPage': { MainTabPage: 'real-tab-page' },
    '../features/create/CreateTogetherPage': { QuickCreateSheet: 'create-sheet' },
    '../features/profile/ProfileFeedPinchZoom': { FEED_PINCH_EVENT: 'love-jt:feed-pinch' }
  };
  const globals = { document, window, Element, HTMLElement: Element, Node: Element,
    navigator: { userAgent: android ? 'Android' : 'iPhone', maxTouchPoints: 2 }, URLSearchParams };
  const shell = load(source, globals, dependencies);
  const guard = load(read('src/utils/nativePinchGuard.ts'), globals);
  const removeGuard = guard.installNativePinchGuard();

  function bind(node) {
    if (!node || typeof node !== 'object') return;
    if (node.props.className === 'app-shell__content') { mainNode = node; node.props.ref.current = main; }
    if (node.props.className === 'app-tab-swipe__stage') { stageNode = node; node.props.ref.current = stage; }
    if (node.type === 'bottom-nav') navNode = node;
    if (node.key && tabs.some((tab) => tab.path === node.key)) {
      const existing = slots.get(node.key);
      if (existing) assert.equal(existing.node.type, node.type, 'A promoted slot must retain its element type');
      const slot = existing ?? { element: new Element(stage), canvas: new Element(), mounts: 1 };
      slot.node = node;
      slot.element.classes = new Set(node.props.className.split(' '));
      slots.set(node.key, slot);
      node.props.ref(slot.element);
      node.props.children.props.ref(slot.canvas);
    }
    for (const child of Array.isArray(node.props.children) ? node.props.children : [node.props.children]) bind(child);
  }
  const render = () => {
    let attempts = 0;
    do {
      assert.ok(attempts++ < 20, 'No React render loop');
      dirty = false; cursor = 0;
      output = shell.AppShell({ bootReady: true });
      bind(output);
      const retainedKeys = new Set((stageNode.props.children ?? []).map((node) => node.key));
      for (const key of slots.keys()) if (!retainedKeys.has(key)) slots.delete(key);
      assert.ok(slots.size <= 2, 'At most active and one real neighbor');
      for (const run of effects.splice(0)) run();
    } while (dirty);
  };
  render();
  const list = (contacts) => Object.assign(contacts, { item: (index) => contacts[index] ?? null });
  const contact = (x, y, identifier = 1, element = target) => ({ clientX: x, clientY: y, identifier, target: element });
  const nativeTouch = (type, x, y, time, extra = {}) => {
    const touch = contact(x, y);
    const event = { type, target, timeStamp: time, cancelable: true, defaultPrevented: false,
      touches: list(type === 'touchend' || type === 'touchcancel' ? [] : [touch]), changedTouches: list([touch]),
      preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, ...extra };
    document.emit(type, event);
    const guardPrevented = event.defaultPrevented;
    main.emit(type, event);
    render();
    return { event, guardPrevented };
  };
  const pointer = (type, x, y, time, pointerType = 'touch') => {
    const event = { pointerType, target, currentTarget: main, pointerId: 1,
      isPrimary: true, button: 0, clientX: x, clientY: y, timeStamp: time,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    mainNode.props[type]?.(event); render();
  };
  return {
    touch: nativeTouch, pointer, stage, slots, navigations, target, window, document, render,
    frame: () => { for (const [key, callback] of [...frames]) { frames.delete(key); callback(); } render(); },
    complete: (renderRoute = true) => {
      stageNode.props.onTransitionEnd({ target: stage, currentTarget: stage, propertyName: 'transform' });
      if (renderRoute) render();
    },
    timeout: () => { for (const [key, timer] of [...timers]) if (timer.delay === 300) { timers.delete(key); timer.callback(); } render(); },
    path: () => location.pathname,
    nav: () => navNode,
    unmount: () => { removeGuard(); for (const cleanup of cleanups.values()) cleanup?.(); assert.equal(frames.size + timers.size, 0); }
  };
}

// First establish the old failure paths on the untouched HEAD implementation.
const oldSource = execFileSync('git', ['show', 'HEAD:web/src/layouts/AppShell.tsx'], { cwd: root, encoding: 'utf8' });
if (!oldSource.includes('touchSwipeHandlersRef')) {
  const old = fixture({ source: oldSource });
  old.pointer('onPointerDown', 250, 100, 0);
  old.pointer('onPointerMove', 130, 104, 300); old.frame();
  assert.equal(old.stage.style.transform, 'translate3d(-120px, 0, 0)');
  old.pointer('onPointerCancel', 130, 104, 301); old.frame(); old.complete();
  assert.equal(old.navigations.length, 0, 'Native pan pointercancel drops even a sufficient drag');
  assert.equal(old.stage.classList.contains('is-settling'), false, 'Cancellation immediately hides the neighbor after its return');
  old.unmount();
  const prelude = fixture({ source: oldSource });
  prelude.pointer('onPointerDown', 200, 100, 0);
  prelude.touch('touchstart', 200, 100, 0);
  prelude.touch('touchmove', 201, 105, 16); // elastic locks at 4px before swipe locks at 8px
  prelude.pointer('onPointerMove', 80, 107, 160); prelude.frame();
  assert.ok(!prelude.stage.classList.contains('is-dragging'), 'Elastic prelude discarded the pending swipe');
  prelude.unmount();
  console.log('REPRODUCED: old pointercancel discards sufficient drag; Android 4px prelude clears pending swipe');
}

const partial = fixture();
partial.touch('touchstart', 200, 100, 0);
partial.touch('touchmove', 155, 103, 300); partial.frame();
const partialNeighbor = partial.slots.get('/app/agenda');
assert.ok(partialNeighbor);
partial.touch('touchend', 155, 103, 450); partial.frame();
assert.equal(partial.stage.style.transform, 'translate3d(0px, 0, 0)');
assert.equal(partial.stage.classList.contains('is-settling'), true);
assert.equal(partial.slots.get('/app/agenda'), partialNeighbor);
partial.complete();
assert.equal(partial.path(), '/app/memories');
assert.equal(partial.navigations.length, 0);
assert.equal(partial.slots.get('/app/agenda'), partialNeighbor);
partial.unmount();

for (const { direction, from, to } of [
  { direction: -1, from: '/app/memories', to: '/app/agenda' },
  { direction: 1, from: '/app/agenda', to: '/app/memories' }
]) {
  for (const fast of [false, true]) {
    const swipe = fixture({ pathname: from });
    swipe.touch('touchstart', 200, 100, 0);
    const delta = fast ? 50 : 115;
    const moved = swipe.touch('touchmove', 200 + direction * delta, 103, fast ? 25 : 350);
    assert.equal(moved.guardPrevented, false);
    assert.equal(moved.event.defaultPrevented, true, 'Only horizontal swipe retains native touch');
    swipe.window.emit('resize', { preventDefault() {} });
    swipe.render(); // unrelated render/height-only resize must retain the drag
    // Normal mobile pointer cancellation cannot kill the touch-owned drag.
    swipe.pointer('onPointerCancel', 200 + direction * delta, 103, 351);
    swipe.frame();
    const neighbor = swipe.slots.get(to);
    const page = neighbor.node.props.children.props.children.props.children;
    assert.equal(page.type, 'real-tab-page');
    assert.equal(page.props.path, to);
    swipe.touch('touchend', 200 + direction * delta, 103, fast ? 30 : 450);
    assert.equal(swipe.navigations.length, 0, 'Route cannot change before snap is applied');
    swipe.complete(); // premature transitionend while snap frame is pending
    assert.equal(swipe.navigations.length, 0);
    swipe.frame();
    assert.equal(swipe.stage.style.transform, `translate3d(${direction * 360}px, 0, 0)`);
    swipe.complete(false);
    swipe.complete(false); // duplicate transitionend before router paints
    assert.equal(swipe.navigations.length, 1);
    assert.equal(swipe.stage.classList.contains('is-settling'), true, 'Keep snapped pair while route promotion is pending');
    swipe.render();
    assert.equal(swipe.path(), to);
    assert.equal(swipe.slots.get(to), neighbor, 'Keyed neighbor instance survives route promotion');
    assert.equal(neighbor.node.props.children.props.children.props.children.type, page.type);
    assert.equal(neighbor.node.props.children.props.children.props.children.props.path, page.props.path);
    assert.equal(neighbor.node.props.children.props.children.props.value.location.pathname, to);
    assert.equal(neighbor.element.classList.contains('app-tab-swipe__current'), true);
    assert.equal(swipe.stage.style.transform, 'translate3d(0, 0, 0)');
    assert.equal(swipe.nav().type, 'bottom-nav'); // nav stays on real router context
    swipe.unmount();
  }
}

const intent = fixture();
intent.touch('touchstart', 200, 100, 0);
intent.touch('touchmove', 201, 105, 16);
intent.touch('touchmove', 85, 107, 300); intent.frame();
assert.equal(intent.stage.style.transform, 'translate3d(-115px, 0, 0)', '4px vertical prelude cannot steal pending horizontal intent');
intent.touch('touchmove', 80, 280, 400); intent.frame();
assert.equal(intent.stage.style.transform, 'translate3d(-120px, 0, 0)', 'Horizontal intent stays locked despite later vertical drift');
intent.touch('touchend', 80, 280, 450); intent.frame(); intent.complete();
assert.equal(intent.path(), '/app/agenda'); intent.unmount();

for (const android of [false, true]) {
  const vertical = fixture({ android });
  vertical.window.scrollY = 100; vertical.document.scrollingElement.scrollTop = 100;
  vertical.touch('touchstart', 100, 100, 0);
  const move = vertical.touch('touchmove', 103, 170, 100);
  assert.equal(move.event.defaultPrevented, false);
  vertical.touch('touchmove', 250, 180, 200);
  assert.equal(vertical.slots.size, 1, 'Vertical intent cannot switch back to horizontal');
  vertical.touch('touchend', 250, 180, 250);
  assert.equal(vertical.navigations.length, 0); vertical.unmount();
}

for (const [pathname, direction] of [['/app/home', 1], ['/app/profile', -1]]) {
  const edge = fixture({ pathname });
  edge.touch('touchstart', 200, 100, 0);
  edge.touch('touchmove', 200 + direction * 120, 103, 200); edge.frame();
  assert.equal(edge.slots.size, 1);
  edge.touch('touchend', 200 + direction * 120, 103, 300); edge.frame(); edge.complete();
  assert.equal(edge.path(), pathname); assert.equal(edge.navigations.length, 0); edge.unmount();
}
const custom = fixture(); custom.target.custom = true;
custom.touch('touchstart', 200, 100, 0);
assert.equal(custom.touch('touchmove', 85, 102, 100).event.defaultPrevented, false);
assert.equal(custom.slots.size, 1); custom.unmount();

const accidental = fixture();
accidental.touch('touchstart', 200, 100, 0);
accidental.touch('touchmove', 170, 102, 10);
accidental.touch('touchend', 170, 102, 11); accidental.frame(); accidental.complete();
assert.equal(accidental.navigations.length, 0, 'Velocity cannot commit a tiny accidental movement'); accidental.unmount();

const cancelled = fixture();
cancelled.touch('touchstart', 200, 100, 0);
cancelled.touch('touchmove', 80, 103, 300); cancelled.frame();
cancelled.touch('touchcancel', 80, 103, 310); cancelled.frame();
assert.equal(cancelled.stage.classList.contains('is-settling'), true);
cancelled.complete(); assert.equal(cancelled.navigations.length, 0); cancelled.unmount();

const reduced = fixture({ reduced: true });
reduced.touch('touchstart', 200, 100, 0);
reduced.touch('touchmove', 80, 103, 300);
reduced.touch('touchend', 80, 103, 400);
assert.equal(reduced.path(), '/app/agenda'); reduced.unmount();
const mouse = fixture();
mouse.pointer('onPointerDown', 200, 100, 0, 'mouse');
mouse.pointer('onPointerMove', 80, 103, 300, 'mouse'); mouse.frame();
mouse.pointer('onPointerUp', 80, 103, 400, 'mouse'); mouse.frame(); mouse.timeout();
assert.equal(mouse.path(), '/app/agenda'); mouse.unmount();

const css = read('src/styles/components.css');
assert.match(css, /\.app-shell__content\s*\{[^}]*touch-action:\s*pan-y/);
assert.match(css, /\.app-tab-swipe__neighbor\s*\{[^}]*visibility:\s*hidden/);
assert.match(css, /\.app-tab-swipe__stage\.is-settling\s*>\s*\.app-tab-swipe__neighbor\s*\{\s*visibility:\s*visible/);
assert.ok(!/\.app-tab-swipe[^{}]*\{[^}]*display:\s*none/.test(css));
assert.match(read('src/components/navigation/BottomNavigation.tsx'), /<NavLink/);
console.log('PASS: partial cancel, distance/velocity commit, left/right, locked axes, one-finger guard, pointercancel, real keyed neighbor promotion, single navigation, two-slot bound, edges, touchcancel, reduced motion, mouse and CSS');
