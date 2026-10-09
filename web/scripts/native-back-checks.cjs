// Execute real history coordination with asynchronous browser traversal events.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, dependencies, globals) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, ...globals, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } });
  return exports;
}
class PopStateEvent {
  constructor(type, options) { this.type = type; this.state = options.state; }
  stopImmediatePropagation() { this.stopped = true; }
}
function fixture(direct = false) {
  const records = [{ url: 'https://offline.invalid/app/home', state: { idx: 0, key: 'home', usr: { kept: true } } }];
  if (!direct) records.push({ url: 'https://offline.invalid/app/profile', state: { idx: 1, key: 'profile' } });
  let index = records.length - 1, routerPops = 0;
  const listeners = [], traversals = [], pending = [], frames = [];
  const window = {
    location: { get href() { return records[index].url; } },
    history: {
      get state() { return records[index].state; },
      pushState(state, title, url) { records.splice(index + 1); records.push({ state, url }); index++; },
      go(delta) { traversals.push(delta); pending.push(delta); },
      back() { this.go(-1); }, forward() { this.go(1); },
    },
    addEventListener(type, callback, capture = false) { listeners.push({ type, callback, capture }); },
    removeEventListener(type, callback) { const i = listeners.findIndex((item) => item.type === type && item.callback === callback); if (i >= 0) listeners.splice(i, 1); },
    requestAnimationFrame(callback) { frames.push(callback); },
    dispatchEvent(event) {
      for (const listener of [...listeners].sort((a, b) => Number(b.capture) - Number(a.capture))) {
        if (listener.type !== event.type || !listeners.includes(listener)) continue;
        listener.callback(event); if (event.stopped) break;
      }
    },
  };
  window.addEventListener('popstate', () => { routerPops++; });
  const history = load('src/components/common/nativeDialogHistory.ts', {}, { window, PopStateEvent });
  const flush = () => {
    let attempts = 0;
    while (pending.length) {
      assert.ok(attempts++ < 10, 'No history loop');
      const next = index + pending.shift();
      if (next < 0 || next >= records.length) continue;
      index = next;
      window.dispatchEvent(new PopStateEvent('popstate', { state: window.history.state }));
    }
  };
  return { window, history, records, traversals, flush, frames: () => frames.splice(0).forEach((frame) => frame()),
    routerPops: () => routerPops, index: () => index };
}

const photo = fixture(); let closed = 0, release;
release = photo.history.registerNativeDialogBack(() => { closed++; release(); });
assert.equal(photo.records.length, 2, 'Regular overlays add no route/history entries');
photo.window.history.back(); photo.flush();
assert.equal(closed, 1, 'Native back uses the same close callback');
assert.equal(photo.index(), 1, 'Profile stays behind its closing photo');
assert.equal(photo.routerPops(), 0, 'Router never unmounts photo during its exit');
assert.equal(photo.history.hasDialogHistory(), false);
photo.window.history.back(); photo.flush();
assert.equal(photo.routerPops(), 1); assert.equal(photo.index(), 0, 'Next back returns to Home');

const nested = fixture(); let parentClosed = 0, childClosed = 0, parentRelease, childRelease;
parentRelease = nested.history.registerNativeDialogBack(() => { parentClosed++; parentRelease(); });
childRelease = nested.history.registerNativeDialogBack(() => { childClosed++; childRelease(); });
nested.window.history.back(); nested.flush();
assert.equal(childClosed, 1); assert.equal(parentClosed, 0);
nested.window.history.back(); nested.flush(); assert.equal(parentClosed, 1);
assert.equal(nested.records.length, 2, 'Nested overlays do not accumulate duplicate route entries');

const veto = fixture(); let busy = true, attempts = 0, vetoRelease;
vetoRelease = veto.history.registerNativeDialogBack(() => { attempts++; if (!busy) vetoRelease(); });
veto.window.history.back(); veto.flush(); assert.equal(veto.index(), 1);
assert.equal(veto.routerPops(), 0, 'Saving veto cannot navigate the underlying route');
busy = false; veto.window.history.back(); veto.flush(); assert.equal(attempts, 2);

const internal = fixture(); const internalRelease = internal.history.registerNativeDialogBack(() => assert.fail('Already closed'));
internalRelease(); assert.equal(internal.traversals.length, 0, 'Internal close does not consume an unrelated route');
internal.window.history.back(); internal.flush(); assert.equal(internal.routerPops(), 1);

const direct = fixture(true); let directClosed = 0, directRelease;
directRelease = direct.history.registerNativeDialogBack(() => { directClosed++; directRelease(); });
assert.equal(direct.window.history.state.usr.kept, true);
direct.window.history.back(); direct.flush(); direct.frames();
assert.equal(directClosed, 1); assert.equal(direct.index(), 0);
assert.deepEqual(direct.traversals, [-1], 'Direct-entry native close never traverses twice');
assert.equal(direct.routerPops(), 0);

const directStack = fixture(true); let walletClosed = 0, detailsClosed = 0, walletRelease, detailsRelease;
walletRelease = directStack.history.registerNativeDialogBack(() => { walletClosed++; walletRelease(); });
detailsRelease = directStack.history.registerNativeDialogBack(() => { detailsClosed++; detailsRelease(); });
assert.equal(directStack.records.length, 2, 'Direct nested sheets share one history step');
directStack.window.history.back(); directStack.flush();
assert.equal(detailsClosed, 1); assert.equal(walletClosed, 0);
assert.equal(directStack.index(), 1, 'Native detail close restores the wallet history step');
const actionRelease = directStack.history.registerNativeDialogBack(() => assert.fail('Programmatic action close'));
const currentRelease = directStack.history.registerNativeDialogBack(() => assert.fail('Programmatic detail close'));
actionRelease(); currentRelease(); directStack.flush();
assert.equal(walletClosed, 0, 'Closing multiple child sheets cannot dismiss the wallet');
assert.equal(directStack.index(), 1);
walletRelease(); directStack.flush();
assert.equal(directStack.index(), 0); assert.equal(directStack.routerPops(), 0);

function routeFixture() {
  const fixtureState = fixture();
  let close = 0, cancel = 0, dialogOpen = false;
  const cleanups = [];
  const react = { useRef: (value) => ({ current: value }), useCallback: (callback) => callback,
    useLayoutEffect: (effect) => cleanups.push(effect()) };
  const { useAnimatedRouteBack } = load('src/components/common/useAnimatedRouteBack.ts', {
    react, './nativeDialogHistory': fixtureState.history, './useDialogFocus': { hasOpenDialog: () => dialogOpen },
  }, { window: fixtureState.window });
  const finish = useAnimatedRouteBack(true, 'profile', () => close++, () => cancel++);
  return { ...fixtureState, finish, close: () => close, cancel: () => cancel,
    setDialog(value) { dialogOpen = value; }, unmount() { cleanups.forEach((cleanup) => cleanup?.()); } };
}
const route = routeFixture(); route.window.history.back(); route.flush();
assert.equal(route.close(), 1); assert.equal(route.routerPops(), 0, 'Route is retained until animation completes');
assert.equal(route.finish(), true); assert.equal(route.routerPops(), 1);
assert.deepEqual(route.traversals, [-1], 'Finishing native exit replays POP without another back'); route.unmount();

const routeInternal = routeFixture(); assert.equal(routeInternal.finish(), false);
routeInternal.window.history.back(); routeInternal.flush();
assert.equal(routeInternal.routerPops(), 1, 'Internal animation completion must not intercept its own navigate(-1)');
assert.equal(routeInternal.close(), 0); routeInternal.unmount();

const forward = routeFixture(); forward.window.history.back(); forward.flush();
forward.window.history.forward(); forward.flush(); assert.equal(forward.cancel(), 1, 'Forward cancels an unfinished native exit');
forward.unmount();

// Exercise the existing Memories photo hook and a native dialog above it.
const memories = fixture();
const cells = [], effects = [], cleanups = new Map(); let cursor = 0, viewer;
const react = {
  useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = initial;
    return [cells[i], (value) => { cells[i] = value; }]; },
  useRef(initial) { const i = cursor++; return cells[i] ??= { current: initial }; },
  useCallback(callback) { const i = cursor++; return cells[i] ??= callback; },
  useEffect(callback, dependencies) { const i = cursor++;
    if (!cells[i] || dependencies.some((value, index) => value !== cells[i][index])) {
      cells[i] = dependencies; effects.push(() => { cleanups.get(i)?.(); cleanups.set(i, callback()); });
    }
  },
};
const { usePhotoMediaViewer } = load('src/components/common/usePhotoMediaViewer.ts', {
  react, './nativeDialogHistory': memories.history,
}, { window: memories.window });
const render = () => { cursor = 0; viewer = usePhotoMediaViewer(); effects.splice(0).forEach((effect) => effect()); };
render(); viewer.open({ id: 'photo' }); render();
assert.equal(viewer.isOpen, true);
let childReleaseAbovePhoto, childWasClosed = 0;
childReleaseAbovePhoto = memories.history.registerNativeDialogBack(() => { childWasClosed++; childReleaseAbovePhoto(); });
memories.window.history.back(); memories.flush(); render();
assert.equal(childWasClosed, 1); assert.equal(viewer.isOpen, true, 'A child dialog cannot close the underlying Memories photo');
memories.window.history.back(); memories.flush(); render();
assert.equal(viewer.isOpen, false, 'Memories native photo close still works');
assert.ok(viewer.photo, 'Keep photo mounted/data available for its exit animation');
assert.equal(memories.routerPops(), 0);
viewer.clear(); render(); cleanups.forEach((cleanup) => cleanup?.());

console.log('PASS: native/internal close, nested dialogs, saving veto, direct entry, preserved route history, animated route completion, forward cancellation and Memories photo coexistence');
