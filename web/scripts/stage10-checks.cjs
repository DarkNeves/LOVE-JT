// Offline checks: compiler API and simulated DOM/SW events only. No app or browser.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

function load(file, globals, dependencies = {}) {
  const source = read(file).replaceAll('import.meta.env.PROD', 'true').replaceAll('import.meta.env.DEV', 'false').replaceAll('import.meta.env.BASE_URL', '"/"');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, require: (name) => {
      assert.ok(name in dependencies, `Unexpected import: ${name}`);
      return dependencies[name];
    }, ...globals
  }, { filename: file });
  return exports;
}

class Element {
  constructor(name, controls = []) { this.name = name; this.controls = controls; this.tabIndex = 0; this.isConnected = true; }
  querySelectorAll() { return this.controls; }
  contains(element) { return element === this || this.controls.includes(element); }
  closest() { return this.hidden || this.inert ? this : null; }
  matches() { return Boolean(this.disabled); }
  hasAttribute(name) { return name === 'data-dialog-initial-focus' && Boolean(this.initial); }
  getClientRects() { return this.hidden ? [] : [{}]; }
  focus() { documentState.activeElement = this; documentState.emit('focusin', { target: this }); }
}
const listeners = new Map();
const documentState = {
  activeElement: null, body: { style: { overflow: 'auto' } },
  addEventListener(type, callback) { if (!listeners.has(type)) listeners.set(type, new Set()); listeners.get(type).add(callback); },
  removeEventListener(type, callback) { listeners.get(type)?.delete(callback); },
  emit(type, event) { for (const callback of [...(listeners.get(type) ?? [])]) { callback(event); if (event.stopped) break; } }
};
const frames = new Map();
let frameId = 0;
const effects = [];
const dialog = load('src/components/common/useDialogFocus.ts', {
  HTMLElement: Element, Node: Element, document: documentState,
  getComputedStyle: (element) => ({ visibility: 'visible', zIndex: String(element.zIndex ?? 'auto') }), queueMicrotask,
  window: {
    requestAnimationFrame: (callback) => { frames.set(++frameId, callback); return frameId; },
    cancelAnimationFrame: (id) => frames.delete(id)
  }
}, { react: { useEffect: (effect) => effects.push(effect()), useLayoutEffect: (effect) => effects.push(effect()), useRef: (value) => ({ current: value }) } });
const flushFrames = () => { for (const [id, callback] of [...frames]) { frames.delete(id); callback(); } };
const key = (value, shift = false) => {
  const event = { key: value, shiftKey: shift, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  documentState.emit('keydown', event);
  return event;
};
function mount(panel, close) { dialog.useDialogFocus({ current: panel }, true, close); return effects.pop(); }

const launcher = new Element('launcher');
launcher.focus();
const hidden = new Element('hidden'); hidden.hidden = true;
const button = new Element('close');
const textarea = new Element('textarea');
const parent = new Element('parent', [hidden, button, textarea]); parent.tabIndex = -1;
let parentClose = 0;
const cleanupParent = mount(parent, () => parentClose++);
flushFrames();
assert.equal(documentState.activeElement, button);
assert.equal(documentState.body.style.overflow, 'hidden');
textarea.focus();
assert.ok(key('Tab').defaultPrevented);
assert.equal(documentState.activeElement, button);
key('Tab', true);
assert.equal(documentState.activeElement, textarea);
launcher.focus();
assert.equal(documentState.activeElement, button, 'background focus is contained');

const childCloseButton = new Element('child close');
const child = new Element('child', [childCloseButton]);
let childClose = 0;
const cleanupChild = mount(child, () => childClose++);
flushFrames();
key('Escape');
assert.equal(childClose, 1);
assert.equal(parentClose, 0, 'Escape affects only the top layer');
cleanupChild();
assert.equal(documentState.activeElement, button);
assert.equal(documentState.body.style.overflow, 'hidden', 'parent retains scroll lock');
cleanupParent();
assert.equal(documentState.activeElement, launcher);
assert.equal(documentState.body.style.overflow, 'auto');

const empty = new Element('empty'); empty.tabIndex = -1;
const cleanupEmpty = mount(empty, () => {});
flushFrames();
assert.equal(documentState.activeElement, empty);
assert.ok(key('Tab').defaultPrevented);
cleanupEmpty();
const earlyCleanup = mount(empty, () => {});
earlyCleanup();
assert.equal(frames.size, 0, 'focus frames are cancelled on cleanup');
assert.equal([...listeners.values()].reduce((total, entries) => total + entries.size, 0), 0);

// Out-of-order unmounts must not unlock or steal focus from the surviving layer.
const cleanupLower = mount(parent, () => {});
const cleanupUpper = mount(child, () => {});
flushFrames();
cleanupLower();
assert.equal(documentState.body.style.overflow, 'hidden');
assert.equal(documentState.activeElement, childCloseButton);
cleanupUpper();
assert.equal(documentState.body.style.overflow, 'auto');
parent.zIndex = 1400;
child.zIndex = 1700;
const cleanupHigher = mount(child, () => childClose++);
const cleanupLaterLower = mount(parent, () => parentClose++);
flushFrames();
assert.equal(documentState.activeElement, childCloseButton, 'CSS stacking wins over effect registration order');
const previousParentCloses = parentClose;
key('Escape');
assert.equal(parentClose, previousParentCloses);
cleanupLaterLower();
cleanupHigher();
console.log('PASS: dialog focus, Tab/Shift+Tab, Escape, nested locks and cleanup');

async function pwaChecks() {
  const bus = new EventTarget();
  const timers = new Map();
  let timerId = 0;
  let reloads = 0;
  let messages = 0;
  const worker = new EventTarget();
  worker.postMessage = (message) => {
    assert.equal(message.type, 'SKIP_WAITING'); messages++;
    queueMicrotask(() => bus.dispatchEvent(new Event('controllerchange')));
  };
  const registration = new EventTarget();
  registration.waiting = worker;
  registration.update = async () => {};
  bus.getRegistrations = async () => [registration];
  const updates = load('src/services/pwaUpdate.ts', {
    navigator: { serviceWorker: bus }, Promise,
    window: {
      location: { reload: () => reloads++ },
      setTimeout: (callback) => { timers.set(++timerId, callback); return timerId; },
      clearTimeout: (id) => timers.delete(id)
    }
  }, { '../config/appVersion': { APP_VERSION: '0.8.0', fetchDeployedAppVersion: async () => null } });
  const first = updates.updatePwaAndReload();
  assert.equal(first, updates.updatePwaAndReload(), 'concurrent update requests share one operation');
  await first;
  assert.equal(messages, 1);
  assert.equal(reloads, 1);
  assert.equal(timers.size, 0);
  updates.reloadPwaOnce();
  assert.equal(reloads, 1);

  // A worker already installing before the update check is still observed.
  registration.waiting = null;
  registration.installing = worker;
  worker.state = 'installing';
  registration.update = async () => {
    registration.waiting = worker;
    worker.state = 'installed';
    worker.dispatchEvent(new Event('statechange'));
  };
  await updates.updatePwaAndReload();
  assert.equal(messages, 2);
  assert.equal(reloads, 1);
  assert.equal(timers.size, 0);
  console.log('PASS: SW activation, existing installation, single reload and timer cleanup');

  const providerEffects = [];
  const stateUpdates = [];
  let stateIndex = 0;
  let registeredOptions;
  bus.controller = {};
  bus.register = async (url, options) => {
    assert.equal(url, '/sw.js'); registeredOptions = options; return registration;
  };
  const react = {
    createContext: () => ({ Provider: 'provider' }),
    useRef: (current) => ({ current }), useCallback: (callback) => callback,
    useMemo: (callback) => callback(), useEffect: (effect) => providerEffects.push(effect()),
    useState: (initial) => { const index = stateIndex++; return [initial, (value) => stateUpdates.push({ index, value })]; }
  };
  const jsx = (type, props) => ({ type, props });
  const provider = load('src/features/pwa/PwaUpdateProvider.tsx', { navigator: { serviceWorker: bus }, console }, {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx }, 'lucide-react': { RefreshCw: () => null },
    '../../services/pwaUpdate': { resolvePendingPwaVersion: async () => null, updatePwaAndReload: async () => {} }
  });
  provider.PwaUpdateProvider({ children: null });
  await Promise.resolve();
  assert.equal(registeredOptions.updateViaCache, 'none');
  assert.equal(stateUpdates.filter((update) => update.index === 2 && update.value === true).length, 1);
  registration.dispatchEvent(new Event('updatefound'));
  worker.dispatchEvent(new Event('statechange'));
  assert.equal(stateUpdates.filter((update) => update.index === 2 && update.value === true).length, 1, 'same waiting worker cannot repeat the notice');
  providerEffects[0]();
  registration.waiting = new EventTarget();
  registration.dispatchEvent(new Event('updatefound'));
  assert.equal(stateUpdates.filter((update) => update.index === 2 && update.value === true).length, 1, 'registration listeners are cleaned up');
  console.log('PASS: update prompt deduplication and registration cleanup');
}

function assetChecks() {
  const cssFiles = ['src/styles/global.css', 'src/styles/components.css', 'src/styles/pages.css', 'src/styles/tokens.css'];
  for (const file of cssFiles) {
    // Vite additionally parses CSS; this verifies local URL targets without loading media.
    for (const match of read(file).matchAll(/url\(['"]?([^)'"\s]+)['"]?\)/g)) {
      if (/^(data:|https?:|#)/.test(match[1])) continue;
      const target = match[1].startsWith('/') ? path.join(root, 'public', match[1]) : path.resolve(root, path.dirname(file), match[1]);
      assert.ok(fs.existsSync(target), `Missing CSS asset in ${file}: ${match[1]}`);
    }
  }
  for (const asset of ['icons/love-jt-192.png', 'icons/love-jt-512.png', 'icons/love-jt-maskable-512.png', 'push-sw.js']) {
    assert.ok(fs.existsSync(path.join(root, 'public', asset)), `Missing PWA asset: ${asset}`);
  }
  if (fs.existsSync(path.join(root, 'dist/version.json'))) {
    assert.equal(JSON.parse(read('dist/version.json')).version, JSON.parse(read('package.json')).version);
    const sw = read('dist/sw.js');
    assert.match(sw, /NetworkOnly/);
    assert.ok(!/\{url:["']version\.json/.test(sw), 'version.json must not enter precache');
  }
  console.log('PASS: referenced CSS/PWA assets and generated version/cache policy');
}

async function privacyChecks() {
  let responseStatus = 502;
  const apiModule = load('src/services/http.ts', {
    Headers, FormData,
    fetch: async () => new Response(JSON.stringify({ error: 'synthetic internal error details' }), { status: responseStatus })
  });
  const api = new apiModule.ApiClient('/api', async () => null);
  await assert.rejects(api.get('/resource'), (error) => !error.message.includes('synthetic internal') && error.status === 502);
  await assert.rejects(api.getBlob('/image'), (error) => !error.message.includes('synthetic internal'));
  responseStatus = 400;
  await assert.rejects(api.get('/resource'), (error) => error.message === 'synthetic internal error details');
  console.log('PASS: production server errors are masked; validation errors remain readable');
}

pwaChecks().then(privacyChecks).then(assetChecks).catch((error) => { console.error(error); process.exitCode = 1; });
