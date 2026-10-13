// Actual TS modules, simulated DOM/events/React hooks. No browser or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');

function load(file, globals, dependencies = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX }
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: (name) => {
    assert.ok(name in dependencies, `Unexpected dependency: ${name}`);
    return dependencies[name];
  }, ...globals });
  return exports;
}

class Surface {
  listeners = new Map();
  addEventListener(type, handler, options) {
    const handlers = this.listeners.get(type) ?? new Set();
    handlers.add(handler);
    this.listeners.set(type, handlers);
    if (type.startsWith('touch') || type.startsWith('gesture')) {
      assert.equal(options.capture, true);
      assert.equal(options.passive, false);
    }
  }
  removeEventListener(type, handler) { this.listeners.get(type)?.delete(handler); }
  emit(type, props = {}) {
    const event = { type, cancelable: true, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { assert.fail('Global protection must preserve propagation'); }, ...props };
    for (const handler of this.listeners.get(type) ?? []) handler(event);
    return event;
  }
}
class Element {
  isConnected = true;
  constructor(region = null) { this.region = region; }
  closest() { return this.region; }
}
const document = new Surface();
const window = new Surface();
const guard = load('src/utils/nativePinchGuard.ts', { document, window, Element, Node: Element });
const removeGuard = guard.installNativePinchGuard();
const page = new Element();
const photo = new Element(); photo.region = photo;
const secondPhoto = new Element(); secondPhoto.region = secondPhoto;
const photoImage = new Element(photo);
const touch = (target) => ({ target });
assert.equal(document.emit('touchstart', { touches: [touch(page)] }).defaultPrevented, false);
assert.equal(document.emit('touchmove', { touches: [touch(page)] }).defaultPrevented, false);
assert.equal(document.emit('touchstart', { touches: [touch(page), touch(page)] }).defaultPrevented, true);
assert.equal(document.emit('touchmove', { touches: [touch(page), touch(page)], cancelable: false }).defaultPrevented, false);
assert.equal(document.emit('gesturechange', { target: photo }).defaultPrevented, true, 'mixed/native session cannot be exempted by retargeting');
assert.equal(document.emit('touchstart', { touches: [touch(photo), touch(photoImage)] }).defaultPrevented, false);
assert.equal(document.emit('touchmove', { touches: [touch(photo), touch(photoImage)] }).defaultPrevented, false);
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  assert.equal(document.emit(type, { target: page }).defaultPrevented, false, 'custom owner survives Safari retargeting');
}
assert.equal(document.emit('touchstart', { touches: [touch(photo), touch(secondPhoto)] }).defaultPrevented, true);
assert.equal(document.emit('touchstart', { touches: [touch(photo), touch(page)] }).defaultPrevented, true);
document.emit('touchend', { touches: [] });
for (const type of ['gesturestart', 'gesturechange', 'gestureend']) {
  assert.equal(document.emit(type, { target: page }).defaultPrevented, true);
  assert.equal(document.emit(type, { target: photoImage }).defaultPrevented, false);
}
document.emit('touchstart', { touches: [touch(photo), touch(photo)] });
window.emit('pagehide');
assert.equal(document.emit('gesturechange', { target: page }).defaultPrevented, true);
for (const type of ['wheel', 'keydown', 'pointerdown']) assert.equal(document.listeners.has(type), false);
removeGuard();
assert.equal([...document.listeners.values(), ...window.listeners.values()].reduce((count, handlers) => count + handlers.size, 0), 0);
console.log('PASS: native pinch, same-photo exemption, mixed contacts, Safari retargeting, one-finger events, desktop and cleanup');

function bootFixture(reduced = false) {
  let state = { status: 'auth-loading', authStatus: 'loading', pathname: '/', isInitialBootstrap: true };
  const cells = [];
  let cursor = 0;
  let dirty = false;
  let output;
  const pendingEffects = [];
  const cleanups = new Map();
  const frames = new Map();
  const timers = new Map();
  let id = 0;
  const doc = new Surface(); doc.visibilityState = 'visible';
  doc.documentElement = { classList: { add() {}, remove() {} } };
  const win = {
    requestAnimationFrame: (callback) => { frames.set(++id, callback); return id; },
    cancelAnimationFrame: (key) => frames.delete(key),
    setTimeout: (callback, delay) => { timers.set(++id, { callback, delay }); return id; },
    clearTimeout: (key) => timers.delete(key)
  };
  const effect = (callback, deps) => {
    const index = cursor++;
    const previous = cells[index];
    if (!previous || deps.some((dep, position) => dep !== previous[position])) {
      cells[index] = deps;
      pendingEffects.push(() => { cleanups.get(index)?.(); cleanups.set(index, callback()); });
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
    useCallback: (callback) => { cursor++; return callback; },
    useEffect: effect, useLayoutEffect: effect
  };
  const jsx = (type, props) => ({ type, props });
  const dependencies = {};
  const source = ts.createSourceFile('AppRouter.tsx', fs.readFileSync(path.join(root, 'src/router/AppRouter.tsx'), 'utf8'), ts.ScriptTarget.Latest, true);
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const name = statement.moduleSpecifier.text;
    dependencies[name] = {};
    for (const binding of statement.importClause?.namedBindings?.elements ?? []) dependencies[name][binding.name.text] = binding.name.text;
  }
  Object.assign(dependencies, {
    './CreationRouteOverlay': { creationOverlayMode: () => null, CreationRouteOverlay: 'creation-layer' },
    react,
    'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' },
    'react-router-dom': { ...dependencies['react-router-dom'], useLocation: () => ({ pathname: state.pathname, search: '', state: null }), useNavigate: () => () => {} },
    'framer-motion': { useReducedMotion: () => reduced },
    '../features/auth/SessionBootstrapProvider': { useSessionBootstrap: () => state },
    '../features/auth/SupabaseAuthProvider': { useSupabaseAuth: () => ({ status: state.authStatus }) },
    '../components/common/BootPresentationContext': { BootPresentationContext: { Provider: 'boot-provider' } }
  });
  const router = load('src/router/AppRouter.tsx', { document: doc, window: win }, dependencies);
  const render = () => {
    let attempts = 0;
    do {
      assert.ok(attempts++ < 20, 'Boot must not enter a render loop');
      dirty = false; cursor = 0;
      output = router.AppRouter();
      for (const run of pendingEffects.splice(0)) run();
    } while (dirty);
    return output;
  };
  const flushFrames = () => { for (const [key, callback] of [...frames]) { frames.delete(key); callback(); } render(); };
  render();
  return {
    update: (next) => { state = { ...state, ...next }; render(); },
    reportHome: (ready) => { output.props.value(ready); render(); },
    frame: flushFrames, timers, frames, doc,
    overlay: () => output.props.children[1],
    surface: () => output.props.children[0],
    finish: (delay) => {
      const entry = [...timers].find(([, timer]) => timer.delay === delay);
      assert.ok(entry, `Expected exit duration ${delay}`);
      timers.delete(entry[0]); entry[1].callback(); render();
    },
    unmount: () => { for (const cleanup of cleanups.values()) cleanup?.(); }
  };
}
for (const reduced of [false, true]) {
  const boot = bootFixture(reduced);
  assert.ok(boot.overlay());
  assert.equal(boot.surface().props.inert, true);
  boot.update({ status: 'loading', authStatus: 'signed-in' });
  assert.equal(boot.overlay().props.phase, 'connection');
  boot.update({ status: 'ready', isInitialBootstrap: false });
  assert.equal(boot.frames.size, 0, 'Redirect must stay covered');
  boot.update({ pathname: '/app/home' });
  boot.frame(); boot.frame();
  assert.equal(boot.overlay().props.isExiting, false, 'Session readiness alone cannot expose Home skeletons');
  boot.reportHome(true);
  boot.frame();
  assert.equal(boot.overlay().props.isExiting, false, 'Allow one settled Home paint');
  boot.frame();
  assert.equal(boot.overlay().props.isExiting, true);
  assert.equal(boot.surface().props.inert, true, 'Keep destination interaction blocked through fade');
  boot.finish(reduced ? 160 : 480);
  assert.equal(boot.overlay(), null);
  assert.equal(boot.surface().props.inert, undefined);
  boot.unmount();
  assert.equal(boot.frames.size + boot.timers.size, 0);
}
const recovery = bootFixture();
recovery.update({ status: 'ready', authStatus: 'signed-in', pathname: '/reset-password', isInitialBootstrap: false });
recovery.frame(); recovery.frame(); recovery.finish(480);
assert.equal(recovery.overlay(), null, 'Password recovery must not be mistaken for an unmounted Home redirect');
recovery.unmount();
const hidden = bootFixture();
hidden.doc.visibilityState = 'hidden';
hidden.update({ status: 'signed-out', authStatus: 'signed-out', pathname: '/login', isInitialBootstrap: false });
assert.equal(hidden.frames.size, 0);
hidden.doc.visibilityState = 'visible'; hidden.doc.emit('visibilitychange');
hidden.frame(); hidden.frame(); hidden.finish(480); hidden.unmount();
const cancelled = bootFixture();
cancelled.update({ status: 'signed-out', authStatus: 'signed-out', pathname: '/login', isInitialBootstrap: false });
cancelled.frame(); cancelled.frame(); cancelled.unmount();
assert.equal(cancelled.frames.size + cancelled.timers.size, 0);
console.log('PASS: boot redirects, real Home readiness, paint barrier, exit, reduced motion, recovery, hidden tabs and cleanup');
