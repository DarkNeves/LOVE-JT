// Deterministic checks using the actual TS modules and simulated SW events.
// No browser, server, network requests or real timers.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const CURRENT = 'a'.repeat(40);
const PUBLISHED = 'b'.repeat(40);

function load(file, globals, dependencies, buildId = CURRENT) {
  const env = { VITE_APP_VERSION: '0.8.0', VITE_APP_BUILD_ID: buildId, BASE_URL: '/', PROD: true };
  const source = fs.readFileSync(path.join(root, file), 'utf8').replaceAll('import.meta.env', JSON.stringify(env));
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX } }).outputText;
  const exports = {};
  vm.runInNewContext(code, {
    exports, AbortController, URL,
    require: (name) => { assert.ok(name in dependencies, `Unexpected dependency: ${name}`); return dependencies[name]; },
    ...globals
  }, { filename: file });
  return exports;
}

function fixture(mode = 'success', storage = new Map(), current = CURRENT) {
  const timers = new Map();
  let timerId = 0;
  const counts = { fetch: 0, register: 0, update: 0, skip: 0, reload: 0, ports: 0 };
  const window = {
    location: { origin: 'https://love-jt.test', reload: () => counts.reload++ },
    sessionStorage: { getItem: (key) => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, value), removeItem: (key) => storage.delete(key) },
    setTimeout: (callback, delay) => { timers.set(++timerId, { callback, delay }); return timerId; },
    clearTimeout: (id) => timers.delete(id)
  };
  class Port {
    constructor() { this.closed = false; counts.ports++; }
    postMessage(data) { queueMicrotask(() => { if (!this.peer.closed) this.peer.onmessage?.({ data }); }); }
    close() { if (!this.closed) { this.closed = true; counts.ports--; } }
  }
  class MessageChannel {
    constructor() { this.port1 = new Port(); this.port2 = new Port(); this.port1.peer = this.port2; this.port2.peer = this.port1; }
  }
  const container = new EventTarget();
  const registration = new EventTarget();
  class Worker extends EventTarget {
    constructor(buildId, state) { super(); this.buildId = buildId; this.state = state; }
    postMessage(message, ports) {
      if (message.type === 'GET_APP_BUILD_ID') { ports[0].postMessage({ buildId: this.buildId }); return; }
      assert.equal(message.type, 'SKIP_WAITING');
      counts.skip++;
      if (mode === 'activation-timeout') return;
      queueMicrotask(() => {
        this.state = 'activated'; registration.waiting = null; registration.active = this; container.controller = this;
        this.dispatchEvent(new Event('statechange'));
        container.dispatchEvent(new Event('controllerchange'));
      });
    }
  }
  const waiting = new Worker(mode === 'wrong-worker' ? 'c'.repeat(40) : PUBLISHED, mode === 'installing' ? 'installing' : 'installed');
  registration.active = new Worker(current, 'activated');
  container.controller = registration.active;
  registration.waiting = mode === 'installing' ? null : waiting;
  registration.installing = mode === 'installing' ? waiting : null;
  registration.update = async () => {
    counts.update++;
    if (mode === 'update-failure') throw new Error('offline');
    if (mode === 'update-timeout') return new Promise(() => {});
    if (mode === 'installing') {
      waiting.state = 'installed'; registration.waiting = waiting; registration.installing = null;
      waiting.dispatchEvent(new Event('statechange'));
    }
  };
  container.register = async (url, options) => {
    counts.register++;
    assert.equal(url, '/sw.js'); assert.equal(options.updateViaCache, 'none');
    return registration;
  };
  const globals = {
    window, navigator: mode === 'no-sw' ? {} : { serviceWorker: container }, MessageChannel,
    fetch: async (_url, options) => {
      counts.fetch++;
      assert.equal(options.cache, 'no-store');
      if (mode === 'offline') throw new Error('offline');
      if (mode === 'fetch-timeout') return new Promise((_resolve, reject) => options.signal.addEventListener('abort', () => reject(new Error('timeout'))));
      return { ok: true, json: async () => mode === 'invalid-json' ? null : { version: '0.8.0', buildId: mode === 'same-build' ? current : PUBLISHED } };
    }
  };
  const config = load('src/config/appVersion.ts', globals, {}, current);
  const updates = load('src/services/pwaUpdate.ts', globals, { '../config/appVersion': config }, current);
  const fire = (delay) => {
    for (const [id, timer] of [...timers]) if (timer.delay === delay) { timers.delete(id); timer.callback(); }
  };
  return { counts, timers, updates, config, storage, fire, container, registration };
}

async function flush() { for (let index = 0; index < 30; index++) await Promise.resolve(); }

async function checks() {
  const boot = fixture();
  const first = boot.config.fetchPublishedAppBuildOnce();
  assert.equal(first, boot.config.fetchPublishedAppBuildOnce(), 'StrictMode shares the same boot request');
  assert.equal((await boot.updates.resolvePendingPwaBuild()).buildId, PUBLISHED);
  await boot.updates.resolvePendingPwaBuild();
  assert.equal(boot.counts.fetch, 1, 'rerenders/manual context calls cannot fetch again');
  assert.equal(boot.timers.size, 0);
  assert.equal(await fixture('same-build').updates.resolvePendingPwaBuild(), null);
  for (const mode of ['offline', 'invalid-json', 'fetch-timeout']) {
    const context = fixture(mode);
    const result = context.updates.resolvePendingPwaBuild();
    if (mode === 'fetch-timeout') context.fire(5000);
    assert.equal(await result, null);
    await context.updates.resolvePendingPwaBuild();
    assert.equal(context.counts.fetch, 1);
    assert.equal(context.timers.size, 0);
    assert.equal(context.counts.reload, 0);
  }
  boot.updates.dismissPwaUpdateNotice();
  await boot.updates.resolvePendingPwaBuild();
  assert.equal(boot.updates.isPwaUpdateNoticeDismissed(), true);
  assert.equal(fixture().updates.isPwaUpdateNoticeDismissed(), false, 'new document can offer the update again');

  const providerFixture = fixture();
  const effects = [];
  const stateWrites = [];
  let pathname = '/onboarding/pair';
  let status = 'needs-room';
  let pendingBuild = null;
  const react = {
    createContext: () => ({ Provider: 'provider' }),
    useState: (value) => [typeof value === 'function' ? value() : value === null ? pendingBuild : value, (next) => stateWrites.push(next)],
    useRef: (current) => ({ current }), useEffect: (effect) => effects.push(effect),
    useCallback: (callback) => callback, useMemo: (callback) => callback()
  };
  const jsx = (type, props) => ({ type, props });
  const provider = load('src/features/pwa/PwaUpdateProvider.tsx', {}, {
    react, 'react/jsx-runtime': { jsx, jsxs: jsx },
    'react-router-dom': { useLocation: () => ({ pathname }) },
    '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ status, room: null }) },
    'react-dom': { createPortal: (node) => node }, 'lucide-react': { Heart: 'heart', RefreshCw: 'refresh' },
    '../../components/common/useDialogFocus': { useDialogFocus: () => {} },
    '../../components/common/LoveLoadingExperience': { LoveLoadingExperience: 'loading-experience' },
    '../../services/pwaUpdate': providerFixture.updates
  });
  provider.PwaUpdateProvider({ children: null });
  const cleanupFirstMount = effects[0]();
  cleanupFirstMount();
  const cleanupSecondMount = effects[0]();
  await flush();
  assert.equal(providerFixture.counts.fetch, 1, 'StrictMode effects fetch only once');
  assert.equal(providerFixture.counts.register, 1, 'StrictMode effects register the existing SW only once');
  assert.equal(stateWrites.filter((value) => value?.buildId === PUBLISHED).length, 1);
  const writesAfterBoot = stateWrites.length;
  providerFixture.registration.dispatchEvent(new Event('updatefound'));
  providerFixture.registration.waiting.dispatchEvent(new Event('statechange'));
  await flush();
  assert.equal(stateWrites.length, writesAfterBoot, 'background worker events cannot reveal a mid-session notice');
  cleanupSecondMount();
  pendingBuild = { version: '0.8.0', buildId: PUBLISHED };
  const getUpdateNotice = () => provider.PwaUpdateProvider({ children: null }).props.children[1];
  assert.equal(getUpdateNotice().type, 'aside', 'a document stuck at pairing can install the update before Home');
  status = 'closed';
  assert.equal(getUpdateNotice(), null, 'the public page contains no install or update controls at a former onboarding URL');
  status = 'needs-room';
  pathname = '/app/finance';
  assert.equal(getUpdateNotice(), null, 'another route still waits until Home is ready');

  for (const mode of ['success', 'installing', 'no-sw']) {
    const context = fixture(mode);
    const operation = context.updates.updatePwaAndReload(PUBLISHED);
    if (mode !== 'no-sw') assert.equal(operation, context.updates.updatePwaAndReload(PUBLISHED));
    await operation;
    await context.updates.updatePwaAndReload(PUBLISHED);
    assert.equal(context.counts.reload, 1);
    assert.equal(context.counts.skip, mode === 'no-sw' ? 0 : 1);
    assert.equal(context.timers.size, 0);
    assert.equal(context.counts.ports, 0);
    assert.equal(context.storage.get('love-jt-updating-to-build'), PUBLISHED);
  }
  const explicitLegacyCaller = fixture('same-build');
  assert.equal(await explicitLegacyCaller.updates.resolvePendingPwaBuild(), null);
  await explicitLegacyCaller.updates.updatePwaAndReload();
  assert.equal(explicitLegacyCaller.counts.skip, 1, 'existing manual callers can apply a worker found after boot');
  assert.equal(explicitLegacyCaller.counts.fetch, 1, 'manual application does not refetch version.json');
  for (const mode of ['update-failure', 'update-timeout', 'activation-timeout', 'wrong-worker']) {
    const context = fixture(mode);
    const rejected = assert.rejects(context.updates.updatePwaAndReload(PUBLISHED));
    await flush();
    if (mode !== 'update-failure') context.fire(25000);
    await rejected;
    await flush();
    assert.equal(context.counts.reload, 0, `${mode} must not reload prematurely`);
    assert.equal(context.timers.size, 0);
    assert.equal(context.counts.ports, 0);
    assert.equal(context.storage.size, 0);
    if (mode === 'update-failure') {
      context.registration.update = async () => {};
      await context.updates.updatePwaAndReload(PUBLISHED);
      assert.equal(context.counts.reload, 1, 'a failed attempt can be retried explicitly');
    }
  }
  const marker = new Map([['love-jt-updating-to-build', PUBLISHED]]);
  const oldBundle = fixture('success', marker);
  await assert.rejects(oldBundle.updates.updatePwaAndReload(PUBLISHED), 'same old bundle cannot enter a reload loop');
  assert.equal(oldBundle.counts.reload, 0);
  const updated = fixture('same-build', marker, PUBLISHED);
  assert.equal(await updated.updates.resolvePendingPwaBuild(), null);
  assert.equal(marker.size, 0, 'successful build clears the marker');

  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'dist/version.json'), 'utf8'));
  const sw = fs.readFileSync(path.join(root, 'dist/sw.js'), 'utf8');
  const metadata = fs.readFileSync(path.join(root, `dist/sw-build-${manifest.buildId}.js`), 'utf8');
  assert.deepEqual(Object.keys(manifest).sort(), ['buildId', 'version']);
  assert.equal(manifest.version, JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version);
  assert.match(sw, /NetworkOnly/);
  assert.ok(!/\{url:["']version\.json/.test(sw));
  assert.ok(sw.includes(`/sw-build-${manifest.buildId}.js`));
  const assets = path.join(root, 'dist/assets');
  assert.ok(fs.readdirSync(assets).filter((file) => /^index-.*\.js$/.test(file))
    .some((file) => fs.readFileSync(path.join(assets, file), 'utf8').includes(manifest.buildId)), 'compiled app embeds the same build as the manifest and worker');
  assert.match(fs.readFileSync(path.join(root, 'dist/_headers'), 'utf8'), /\/version\.json\s+Cache-Control: no-store, no-cache, must-revalidate/);
  let handler;
  let answered;
  vm.runInNewContext(metadata, { self: { addEventListener: (_name, callback) => { handler = callback; } } });
  handler({ data: { type: 'GET_APP_BUILD_ID' }, ports: [{ postMessage: (data) => { answered = data.buildId; } }] });
  assert.equal(answered, manifest.buildId);
  console.log('PASS: single boot request, offline/timeout, build comparison, dismissal, SW activation, failures, cleanup, reload guard and generated metadata');
}

module.exports = checks;
if (require.main === module) checks().catch((error) => { console.error(error); process.exitCode = 1; });
