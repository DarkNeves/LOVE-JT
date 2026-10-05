// Execute the actual AppShell/guard with simulated hooks, DOM and touch/pointer
// streams, including native pointer cancellation. No browser, network or timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
// Exercise the real tab order, including Finance, rather than a stale copy.
const tabs = [...read('src/components/navigation/mainTabs.ts').matchAll(/\bpath:\s*['"]([^'"]+)['"]/g)]
  .map((match) => ({ path: match[1] }));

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
  offsetHeight = 720;
  scrollHeight = 720;
  scrollTop = 0;
  style = { transform: '', setProperty(key, value) { this[key] = value; }, removeProperty(key) { delete this[key]; } };
  classes = new Set();
  classList = {
    add: (...values) => values.forEach((value) => this.classes.add(value)),
    remove: (...values) => values.forEach((value) => this.classes.delete(value)),
    contains: (value) => this.classes.has(value),
    toggle: (value, active) => active ? this.classes.add(value) : this.classes.delete(value)
  };
  listeners = new Map();
  captures = new Set();
  boundsReads = 0;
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
  getBoundingClientRect() { this.boundsReads++; return { width: this.clientWidth }; }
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
  let stateWrites = 0;
  let clock = 0;
  let frameRequests = 0;
  let frameCancellations = 0;
  let id = 0;
  const effects = [];
  const cleanups = new Map();
  const frames = new Map();
  const timers = new Map();
  const navigations = [];
  const slots = new Map();
  const observers = new Set();
  const main = new Element();
  const viewport = new Element(main);
  const stage = new Element(viewport);
  const target = new Element(main); target.overflowX = 'hidden'; // nested card pan arbitration
  const document = new Element();
  document.documentElement = new Element();
  document.body = new Element();
  document.scrollingElement = new Element();
  document.querySelector = () => null;
  const window = new Element();
  Object.assign(window, {
    scrollY: 0, innerWidth: 360, history: { scrollRestoration: 'auto' },
    requestAnimationFrame: (callback) => { frameRequests++; frames.set(++id, callback); return id; },
    cancelAnimationFrame: (key) => { frameCancellations++; frames.delete(key); },
    setTimeout: (callback, delay) => { timers.set(++id, { callback, delay }); return id; },
    clearTimeout: (key) => timers.delete(key),
    scrollTo: ({ top }) => { window.scrollY = Math.min(top, Math.max(0, Number.parseFloat(viewport.style.height ?? '720') - 720)); },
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
        stateWrites++;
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
    '../components/common/nativeDialogHistory': { hasTopNativeDialogHistory: () => false },
    '../features/profile/ProfileFeedPinchZoom': { FEED_PINCH_EVENT: 'love-jt:feed-pinch' }
  };
  const globals = { document, window, Element, HTMLElement: Element, Node: Element, performance: { now: () => clock },
    navigator: { userAgent: android ? 'Android' : 'iPhone', maxTouchPoints: 2 }, URLSearchParams,
    ResizeObserver: class {
      constructor(callback) { this.callback = callback; observers.add(this); }
      observe(element) { this.element = element; }
      disconnect() { observers.delete(this); }
    }
  };
  const shell = load(`${source}\nexport { swipeSnapDuration, sampleSwipeVelocity, swipeEdgeOffset };`, globals, dependencies);
  const guard = load(read('src/utils/nativePinchGuard.ts'), globals);
  const removeGuard = guard.installNativePinchGuard();

  function bind(node) {
    if (!node || typeof node !== 'object') return;
    if (node.props.className === 'app-shell__content') { mainNode = node; node.props.ref.current = main; }
    if (node.props.className === 'app-tab-swipe__viewport') node.props.ref.current = viewport;
    if (node.props.className === 'app-tab-swipe__stage') { stageNode = node; node.props.ref.current = stage; }
    if (node.type === 'bottom-nav') navNode = node;
    if (node.type === 'real-tab-page') assert.equal(node.props.active, node.props.path === location.pathname,
      'Cached and preview Agenda pages receive inactive state');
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
    clock = Math.max(clock, time);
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
    clock = Math.max(clock, time);
    const event = { pointerType, target, currentTarget: main, pointerId: 1,
      isPrimary: true, button: 0, clientX: x, clientY: y, timeStamp: time,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } };
    mainNode.props[type]?.(event); render();
  };
  return {
    touch: nativeTouch, pointer, stage, viewport, slots, navigations, target, window, document, render,
    frame: () => { clock += 16; for (const [key, callback] of [...frames]) { frames.delete(key); callback(); } render(); },
    complete: (renderRoute = true, elapsed = Number.parseFloat(stage.style['--tab-swipe-snap-duration']) || 0) => {
      clock += elapsed;
      stageNode.props.onTransitionEnd({ target: stage, currentTarget: stage, propertyName: 'transform' });
      if (renderRoute) render();
    },
    timeout: () => { for (const [key, timer] of [...timers]) { clock += timer.delay; timers.delete(key); timer.callback(); } render(); },
    physics: shell,
    frameRequests: () => frameRequests,
    frameCancellations: () => frameCancellations,
    pendingFrames: () => frames.size,
    stateWrites: () => stateWrites,
    resizePage: (path, height) => {
      const element = slots.get(path).element;
      element.offsetHeight = height;
      for (const observer of observers) if (observer.element === element) observer.callback();
    },
    // Simulate the declared flex layout: fixed basis=viewport, no shrink/grow.
    // Check all vertices across route promotion, not merely stable React keys.
    geometry: () => {
      const translation = Number(stage.style.transform.match(/translate3d\(([-.\d]+)px/)?.[1] ?? 0);
      return (stageNode.props.children ?? []).map((node, index) => ({
        path: node.key, x: translation + index * stage.clientWidth,
        width: slots.get(node.key).element.clientWidth, height: slots.get(node.key).element.offsetHeight
      }));
    },
    path: () => location.pathname,
    nav: () => navNode,
    unmount: () => { removeGuard(); for (const cleanup of cleanups.values()) cleanup?.(); assert.equal(frames.size + timers.size + observers.size, 0); }
  };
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
  { direction: 1, from: '/app/agenda', to: '/app/memories' },
  { direction: -1, from: '/app/agenda', to: '/app/finance' },
  { direction: 1, from: '/app/finance', to: '/app/agenda' },
  { direction: -1, from: '/app/finance', to: '/app/profile' },
  { direction: 1, from: '/app/profile', to: '/app/finance' },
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
    assert.equal(swipe.stage.style.transform, `translate3d(${direction < 0 ? -360 : 0}px, 0, 0)`);
    const snappedGeometry = swipe.geometry();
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
    assert.deepEqual(swipe.geometry(), snappedGeometry, 'Promotion must not reposition, resize or reorder either physical page');
    assert.equal(swipe.nav().type, 'bottom-nav'); // nav stays on real router context
    swipe.unmount();
  }
}

const intent = fixture();
intent.touch('touchstart', 200, 100, 0);
intent.touch('touchmove', 201, 103, 16);
intent.touch('touchmove', 85, 107, 300); intent.frame();
assert.equal(intent.stage.style.transform, 'translate3d(-115px, 0, 0)', 'Prelude below the new deadzone cannot steal horizontal intent');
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
accidental.touch('touchmove', 188, 102, 10);
accidental.touch('touchend', 188, 102, 11); accidental.frame(); accidental.complete();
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

// Small continuous samples: full-size physical pages, no easing during drag.
for (const direction of [-1, 1]) {
  const slow = fixture({ pathname: direction < 0 ? '/app/memories' : '/app/agenda' });
  slow.touch('touchstart', 200, 100, 0);
  slow.touch('touchmove', 200 + direction * 3, 100, 50);
  assert.equal(slow.pendingFrames(), 0, 'Tap deadzone is only a few pixels');
  let writes;
  let boundsReads;
  for (const [index, distance] of [4, 5, 10, 20, 30, 40, 50, 58].entries()) {
    const movement = slow.touch('touchmove', 200 + direction * distance, 100, 100 * (index + 1));
    assert.equal(movement.guardPrevented, false);
    slow.frame();
    const geometry = slow.geometry();
    const active = geometry.find((page) => page.path === slow.path());
    assert.equal(active.x, direction * distance, 'Rail follows each 5–15px sample exactly 1:1');
    for (const page of geometry) assert.equal(page.width, slow.viewport.clientWidth, 'Both pages stay viewport-wide');
    assert.equal(geometry[1].x - geometry[0].x, slow.viewport.clientWidth, 'No overlap, stretch, seam gap or compression');
    assert.equal(slow.stage.classList.contains('is-settling'), false);
    if (index === 0) { writes = slow.stateWrites(); boundsReads = slow.stage.boundsReads + slow.viewport.boundsReads; }
    else {
      assert.equal(slow.stateWrites(), writes, 'No React state writes per frame');
      assert.equal(slow.stage.boundsReads + slow.viewport.boundsReads, boundsReads, 'No DOM geometry reads per touchmove/frame');
    }
  }
  slow.touch('touchend', 200 + direction * 58, 100, 900); // 16.1%, negligible release velocity
  const duration = Number.parseFloat(slow.stage.style['--tab-swipe-snap-duration']);
  assert.ok(duration >= 100 && duration <= 190);
  slow.frame(); const before = slow.geometry(); slow.complete();
  assert.equal(slow.path(), direction < 0 ? '/app/agenda' : '/app/memories');
  assert.deepEqual(slow.geometry(), before, 'Logical promotion does not recompose the rail');
  slow.unmount();
}

const coalesced = fixture();
coalesced.touch('touchstart', 200, 100, 0);
for (const distance of [5, 10, 20, 30]) coalesced.touch('touchmove', 200 - distance, 100, distance * 4);
assert.equal(coalesced.pendingFrames(), 1, 'Keep one pending frame without cancelling/postponing it on each sample');
assert.equal(coalesced.frameRequests(), 1);
assert.equal(coalesced.frameCancellations(), 0, 'Incoming drag samples never cancel an existing RAF');
coalesced.frame();
assert.equal(coalesced.geometry()[0].x, -30, 'Frame consumes latest sample');
coalesced.touch('touchcancel', 170, 100, 150); coalesced.frame(); coalesced.complete(); coalesced.unmount();

function snap(distance, moveTime, endTime) {
  const swipe = fixture();
  swipe.touch('touchstart', 200, 100, 0);
  swipe.touch('touchmove', 200 - distance, 100, moveTime); swipe.frame();
  swipe.touch('touchend', 200 - distance, 100, endTime);
  assert.equal(swipe.geometry()[0].x, -distance, 'Snap starts at exact release position');
  const duration = Number.parseFloat(swipe.stage.style['--tab-swipe-snap-duration']);
  swipe.frame(); swipe.complete();
  assert.equal(swipe.path(), '/app/agenda'); swipe.unmount();
  return duration;
}
const farDuration = snap(58, 2500, 3500);
const nearDuration = snap(306, 2500, 3500); // only 15% remains
const fastDuration = snap(24, 35, 40); // short decided flick, below distance threshold
assert.ok(nearDuration < farDuration, 'Short remaining travel gives a shorter snap');
assert.ok(fastDuration < farDuration, 'Release speed shortens snap');
for (const duration of [farDuration, nearDuration, fastDuration]) assert.ok(duration >= 100 && duration <= 190);

// Exercise recent release intention through the actual touch lane, including
// acceleration after a slow start, braking, pauses, and the final release sample.
for (const { samples, commit, label } of [
  { samples: [[8, 400], [24, 416], [24, 420]], commit: true, label: 'late acceleration' },
  { samples: [[24, 16], [26, 116], [26, 120]], commit: false, label: 'braking after fast start' },
  { samples: [[24, 16], [24, 90]], commit: false, label: 'stationary pause before release' },
  { samples: [[10, 16], [24, 24]], commit: true, label: 'final release position contributes to velocity' }
]) {
  const recent = fixture();
  recent.touch('touchstart', 200, 100, 0);
  for (const [index, [distance, time]] of samples.entries()) {
    recent.touch(index === samples.length - 1 ? 'touchend' : 'touchmove', 200 - distance, 100, time);
    recent.frame();
  }
  recent.complete();
  assert.equal(recent.path(), commit ? '/app/agenda' : '/app/memories', label);
  recent.unmount();
}

const physicsFixture = fixture({ android: false });
const { swipeSnapDuration, swipeEdgeOffset, sampleSwipeVelocity } = physicsFixture.physics;
for (const direction of [-1, 1]) {
  let previousDuration = 0;
  for (const distance of [1, 12, 54, 180, 360]) {
    const calm = swipeSnapDuration(0, direction * distance, 360, 0);
    const fast = swipeSnapDuration(0, direction * distance, 360, direction * 2);
    assert.ok(calm >= previousDuration && calm >= 100 && calm <= 190);
    assert.ok(fast >= 100 && fast <= calm, 'Aligned release speed shortens remaining travel');
    assert.equal(swipeSnapDuration(0, direction * distance, 360, -direction * 2), calm,
      'Velocity away from the target cannot accelerate a cancellation');
    previousDuration = calm;
  }
  assert.equal(swipeSnapDuration(0, direction * 360, 360, 0), 190);
  assert.equal(swipeSnapDuration(0, direction * 360, 360, direction * 2), 120);
  assert.equal(swipeSnapDuration(0, direction * 12, 360, direction * 2), 100);
}
assert.equal(swipeSnapDuration(30, 30, 360, 2), 0, 'No animation for an already reached endpoint');

const sampled = { velocityX: 0, lastX: 0, lastTime: 0, samples: [{ x: 0, time: 0 }] };
for (let time = 1; time <= 100; time++) sampleSwipeVelocity(sampled, { x: -time * 0.5, time });
assert.ok(sampled.samples.length <= 8, 'Velocity history remains bounded');
assert.equal(sampled.velocityX, -0.5, 'Uniform motion remains independent of event frequency');
sampleSwipeVelocity(sampled, { x: -50, time: 100 });
assert.equal(sampled.velocityX, -0.5, 'Repeated timestamps never generate a velocity spike');
sampleSwipeVelocity(sampled, { x: -50, time: 160 });
assert.equal(sampled.velocityX, 0, 'A pause expires old velocity');
physicsFixture.unmount();

// Progressive edge damping is responsive initially and smoothly bounded.
for (const [pathname, direction] of [['/app/home', 1], ['/app/profile', -1]]) {
  const edge = fixture({ pathname });
  edge.touch('touchstart', 200, 100, 0);
  let previous = 0;
  let previousIncrement = Infinity;
  for (let distance = 20; distance <= 360; distance += 20) {
    edge.touch('touchmove', 200 + direction * distance, 100, distance * 4); edge.frame();
    const offset = edge.geometry()[0].x;
    assert.equal(offset, swipeEdgeOffset(direction * distance));
    const absolute = Math.abs(offset);
    assert.ok(absolute > previous && absolute < 64);
    assert.ok(absolute - previous < previousIncrement, 'Resistance increases continuously without a hard clamp');
    previousIncrement = absolute - previous;
    previous = absolute;
  }
  assert.equal(edge.slots.size, 1);
  edge.touch('touchend', 200 + direction * 360, 100, 1500);
  edge.frame(); edge.complete();
  assert.equal(edge.geometry()[0].x, 0);
  assert.equal(edge.navigations.length, 0);
  edge.unmount();
}

const completion = fixture();
completion.touch('touchstart', 200, 100, 0);
completion.touch('touchmove', 140, 100, 500); completion.frame();
completion.touch('touchend', 140, 100, 800); completion.frame();
const completionGeometry = completion.geometry();
const completionDuration = Number.parseFloat(completion.stage.style['--tab-swipe-snap-duration']);
completion.complete(true, 0); // stale transitionend after the snap RAF
completion.complete(true, completionDuration - 1);
assert.equal(completion.navigations.length, 0, 'Early transitionend cannot clear or promote a running snap');
assert.equal(completion.stage.classList.contains('is-settling'), true);
completion.complete(true, 1);
assert.equal(completion.navigations.length, 1);
assert.equal(completion.stage.classList.contains('is-settling'), false);
assert.deepEqual(completion.geometry(), completionGeometry, 'Completion clears transition without changing rendered endpoints');
completion.unmount();

const below = fixture();
below.touch('touchstart', 200, 100, 0);
below.touch('touchmove', 143, 100, 500); below.frame(); // 57px, just below the 57.6px threshold
const neighborBeforeCancel = below.slots.get('/app/agenda');
below.touch('touchend', 143, 100, 800);
assert.equal(below.geometry()[0].x, -57, 'Cancel never resets to zero before snap-back');
const cancelDuration = Number.parseFloat(below.stage.style['--tab-swipe-snap-duration']);
assert.ok(cancelDuration >= 100 && cancelDuration <= 115, 'Near-threshold cancellation returns with a short proportional snap');
assert.equal(below.stage.classList.contains('is-settling'), true);
below.frame(); below.complete();
assert.equal(below.path(), '/app/memories');
assert.equal(below.slots.get('/app/agenda'), neighborBeforeCancel);
below.unmount();

const scroll = fixture();
scroll.resizePage('/app/memories', 2200);
scroll.window.scrollY = 600;
scroll.touch('touchstart', 200, 100, 0);
scroll.touch('touchmove', 140, 100, 500); scroll.frame();
scroll.resizePage('/app/agenda', 1400);
const agendaInstance = scroll.slots.get('/app/agenda'); agendaInstance.localDraft = 'preserved';
const screenY = (slot) => Number(slot.canvas.style.transform.match(/translate3d\(0, ([-.\d]+)px/)?.[1] ?? 0) - scroll.window.scrollY;
const enteringY = screenY(agendaInstance);
scroll.touch('touchend', 140, 100, 800); scroll.frame(); scroll.complete();
assert.equal(scroll.window.scrollY, 0);
assert.equal(screenY(agendaInstance), enteringY, 'Vertical compensation and root scroll promotion preserve rendered position');
assert.equal(scroll.slots.get('/app/agenda').localDraft, 'preserved');
scroll.touch('touchstart', 200, 100, 1000);
scroll.touch('touchmove', 260, 100, 1500); scroll.frame();
const memoriesInstance = scroll.slots.get('/app/memories');
const returningY = screenY(memoriesInstance);
scroll.touch('touchend', 260, 100, 1800); scroll.frame(); scroll.complete();
assert.equal(scroll.window.scrollY, 600, 'Restore stored scroll against destination natural height');
assert.equal(screenY(memoriesInstance), returningY, 'Return promotion preserves identical content pixels');
assert.equal(scroll.viewport.style.height, '2200px');
scroll.unmount();

const reverseAtRelease = fixture();
reverseAtRelease.touch('touchstart', 200, 100, 0);
reverseAtRelease.touch('touchmove', 190, 100, 200); reverseAtRelease.frame();
reverseAtRelease.touch('touchend', 260, 100, 500); // final release sample switches neighbor
assert.equal(reverseAtRelease.geometry().find((page) => page.path === '/app/memories').x, 60,
  'Opposite neighbor insertion preserves exact release position before the next paint');
reverseAtRelease.frame(); const reversedGeometry = reverseAtRelease.geometry(); reverseAtRelease.complete();
assert.equal(reverseAtRelease.path(), '/app/home');
assert.deepEqual(reverseAtRelease.geometry(), reversedGeometry);
reverseAtRelease.unmount();

const css = read('src/styles/components.css');
const snapCurve = css.match(/\.app-tab-swipe__stage\.is-settling\s*\{[^}]*cubic-bezier\(([^)]+)\)/)[1].split(',').map(Number);
assert.deepEqual(snapCurve, [0.22, 1, 0.36, 1]);
const cubic = (t, a, b) => 3 * (1 - t) ** 2 * t * a + 3 * (1 - t) * t ** 2 * b + t ** 3;
// Invert the actual CSS curve and sample both commit and cancellation paths.
// Every sampled position stays between endpoints, with no reversal or bounce.
for (const [from, to] of [[-54, 0], [-58, -360], [-306, -360], [54, 0], [58, 360]]) {
  let previousProgress = 0;
  for (let frame = 0; frame <= 100; frame++) {
    let low = 0; let high = 1;
    const timeFraction = frame / 100;
    for (let step = 0; step < 30; step++) {
      const mid = (low + high) / 2;
      if (cubic(mid, snapCurve[0], snapCurve[2]) < timeFraction) low = mid;
      else high = mid;
    }
    const progress = cubic((low + high) / 2, snapCurve[1], snapCurve[3]);
    const position = from + (to - from) * progress;
    assert.ok(progress >= previousProgress && progress >= 0 && progress <= 1);
    assert.ok(position >= Math.min(from, to) - 1e-6 && position <= Math.max(from, to) + 1e-6);
    previousProgress = progress;
  }
}
assert.match(css, /\.app-shell__content\s*\{[^}]*touch-action:\s*pan-y/);
assert.match(css, /\.app-tab-swipe__stage\s*\{[^}]*display:\s*flex/);
assert.match(css, /\.app-tab-swipe__page\s*\{[^}]*flex:\s*0 0 100%/);
for (const property of ['width', 'min-width', 'max-width']) assert.match(css, new RegExp('\\.app-tab-swipe__page\\s*\\{[^}]*' + property + ':\\s*100%'));
assert.match(css, /\.app-tab-swipe__stage\.is-dragging\s*\{[^}]*transition:\s*none/);
assert.match(css, /\.app-tab-swipe__stage\.is-settling\s*\{[^}]*var\(--tab-swipe-snap-duration/);
assert.ok(!/\.app-tab-swipe[^{}]*\{[^}]*(scale|opacity:|position:\s*absolute|visibility:)/.test(css), 'No deformation, overlays, opacity or visibility switches in the rail');
assert.ok(!/\.app-tab-swipe[^{}]*\{[^}]*display:\s*none/.test(css));
assert.match(read('src/components/navigation/BottomNavigation.tsx'), /<NavLink/);
console.log('PASS: 4px capture, 1:1 continuous drag, 48ms recent/final velocity, 100–190ms proportional snaps, braking/pauses, progressive edges, no curve overshoot, guarded transitionend, physical promotion/scroll/state preservation, single RAF/no per-frame state or geometry reads; previous axis/pinch/cancellation/mouse checks');
