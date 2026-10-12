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
    '../components/motion/LoveMotion': { MainTabMotionContext: { Provider: 'main-tab-motion-provider' } },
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
    if (node.type === 'main-tab-motion-provider') assert.equal(node.props.value, node.props.children.props.path === location.pathname,
      'Only the active content layer returns to full opacity');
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
      assert.ok(slots.size <= (source.includes('const MAIN_TAB_SWIPE_ENABLED = true') ? 2 : 3), 'Bounded cache: active, previous and visited Finance');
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
    // Cached main tabs share geometry, but only the current one is painted.
    // Check all vertices across route promotion, not merely stable React keys.
    geometry: () => {
      const translation = Number(stage.style.transform.match(/translate3d\(([-.\d]+)px/)?.[1] ?? 0);
      return (stageNode.props.children ?? []).map((node, index) => ({
        path: node.key, x: translation + (stageNode.props['data-main-tab-motion'] === 'subtle' ? 0 : index * stage.clientWidth),
        width: slots.get(node.key).element.clientWidth, height: slots.get(node.key).element.offsetHeight
      }));
    },
    path: () => location.pathname,
    selectTab: (path) => { navigate(path); render(); },
    nav: () => navNode,
    unmount: () => { removeGuard(); for (const cleanup of cleanups.values()) cleanup?.(); assert.equal(frames.size + timers.size + observers.size, 0); }
  };
}

// Main tabs respond to navigation links only; horizontal gestures stay internal.
for (const android of [true, false]) for (const tab of tabs) {
  const surface = fixture({ pathname: tab.path, android });
  for (const direction of [-1, 1]) {
    surface.touch('touchstart', 200, 100, 0);
    surface.touch('touchmove', 200 + direction * 150, 103, 50); surface.frame();
    surface.touch('touchend', 200 + direction * 150, 103, 70); surface.frame();
    surface.pointer('onPointerDown', 200, 100, 100, 'mouse');
    surface.pointer('onPointerMove', 200 + direction * 150, 103, 150, 'mouse');
    surface.pointer('onPointerUp', 200 + direction * 150, 103, 170, 'mouse');
    surface.frame();
  }
  assert.equal(surface.path(), tab.path);
  assert.equal(surface.navigations.length, 0, 'Neither mouse nor touch changes main tabs');
  assert.equal(surface.slots.size, 1, 'Dragging never mounts a neighboring tab');
  assert.equal(surface.stage.classes.has('is-dragging'), false);
  assert.equal(surface.pendingFrames(), 0);
  assert.equal(surface.main?.captures?.size ?? 0, 0);
  surface.unmount();
}
assert.match(read('src/components/navigation/BottomNavigation.tsx'), /<NavLink/);

// Exercise every ordered pair, including nonadjacent tabs and rapid reversals.
for (const android of [true,false]) for (const reduced of [true,false]) for (const from of tabs) for (const to of tabs) {
  if (from.path === to.path) continue;
  const surface = fixture({ pathname: from.path, android, reduced });
  const original = surface.slots.get(from.path).element;
  surface.resizePage(from.path, 1800); surface.window.scrollY = 380; surface.window.emit('scroll', {});
  surface.selectTab(to.path);
  assert.equal(surface.slots.size, 2, 'Outgoing tab remains mounted for all combinations');
  assert.equal(surface.slots.get(from.path).element, original);
  assert.ok(surface.geometry().every(page => page.x === 0), 'Main tabs occupy the same horizontal position');
  for (const [path, slot] of surface.slots) {
    assert.equal(slot.node.props.animate, undefined, 'The full page and its background never animate');
    assert.equal(slot.node.props.initial, undefined);
    assert.equal(slot.node.props.transition, undefined);
    assert.equal(slot.node.props.style.visibility, path === to.path ? undefined : 'hidden', 'Only the active page is painted, without crossfade');
    assert.equal(slot.node.props.inert, path === to.path ? undefined : true, 'Outgoing page cannot receive input');
  }
  surface.resizePage(to.path, 1900); surface.window.scrollY = 260; surface.window.emit('scroll', {});
  surface.selectTab(from.path); // Reverse before any animation finishes.
  assert.equal(surface.slots.get(from.path).element, original, 'Returning promotes the same keyed component');
  assert.equal(surface.window.scrollY, 380, 'Tab scroll is restored without resetting its content');
  assert.ok(surface.geometry().every(page => page.x === 0));
  surface.unmount();
}

// Verify the real common page entrance, including Profile's flushTop variant.
for (const mainTabActive of [true,false,null]) for (const reduced of [true,false]) {
  const { PageTransition } = load(read('src/components/motion/LoveMotion.tsx'), {}, {
    react: { createContext: value => ({ value }), useContext: () => mainTabActive },
    'react/jsx-runtime': { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) },
    'framer-motion': { motion: { div: 'motion.div' }, useReducedMotion: () => reduced },
  });
  for (const entrance of ['default','premium','settings']) for (const flushTop of [true,false]) {
    let completed = 0;
    const props = PageTransition({ entrance, flushTop, onEnterComplete: () => { completed++; } }).props;
    if (mainTabActive !== null) {
      assert.deepEqual(Object.keys(props.animate), ['opacity']);
      if (!reduced) assert.deepEqual(Object.keys(props.initial), ['opacity']);
      assert.equal(props.animate.opacity, mainTabActive ? 1 : 0.96, 'No content opacity can fall below 96%');
      if (!reduced) assert.equal(props.initial.opacity, 0.96);
      assert.equal(props.transition.duration, reduced ? 0 : 0.16);
      assert.deepEqual(Array.from(props.transition.ease), [0.4, 0, 0.2, 1]);
    } else if (!reduced && !flushTop && entrance === 'settings') assert.equal(props.initial.x, 12, 'Other route layers retain their own motion');
    props.onAnimationComplete(); assert.equal(completed, mainTabActive === false ? 0 : 1, 'Only active Home preparation completes');
  }
}
console.log('PASS: all main-tab pairs swap without page fade; content opacity stays >=96%, cache/scroll/rapid reversal, reduced motion, Home preparation and disabled Android/iPhone swipe preserved');
