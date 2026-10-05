// Actual Home and same-URL viewer history; no network, account or backend writes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, dependencies, globals = {}) {
  const exports = {};
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  vm.runInNewContext(code, { exports, Date, URLSearchParams, ...globals, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } });
  return exports;
}
const nodes = node => Array.isArray(node) ? node.flatMap(nodes) : node?.props ? [node, ...nodes(node.props.children)] : [];
const jsx = (type, props) => ({ type, props });
const runtime = { jsx, jsxs: jsx, Fragment: 'fragment' };
const memoryDisplay = load('src/utils/memoryDisplay.ts', {});
function fixture(ios, cachedGallery) {
  let cursor = 0, dirty = false, sequence = 0, output;
  const cells = [], effects = [], listeners = new Map(), navigations = [], variants = [];
  const initialHistory = { idx: 2, key: 'home' }, history = [initialHistory];
  const window = {
    location: { href: 'https://love.test/app/home' },
    history: { get state() { return history.at(-1); },
      pushState(state, _, url) { assert.equal(url, window.location.href); history.push(state); },
      replaceState(state) { history[history.length - 1] = state; },
      back() { history.pop(); for (const fn of [...(listeners.get('popstate') ?? [])]) fn({ state: history.at(-1), stopImmediatePropagation() {} }); } },
    addEventListener(name, fn) { if (!listeners.has(name)) listeners.set(name, new Set()); listeners.get(name).add(fn); },
    removeEventListener(name, fn) { listeners.get(name)?.delete(fn); },
    requestAnimationFrame: () => ++sequence, cancelAnimationFrame() {}, setTimeout: () => ++sequence, clearTimeout() {},
  };
  const react = {
    useState(initial) { const i = cursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
      return [cells[i], value => { const next = typeof value === 'function' ? value(cells[i]) : value;
        if (next !== cells[i]) { cells[i] = next; dirty = true; } }]; },
    useRef: value => cells[cursor++] ??= { current: value },
    useMemo(fn) { cursor++; return fn(); }, useCallback(fn) { cursor++; return fn; },
    useEffect(fn, deps) { const i = cursor++, previous = cells[i];
      if (!previous || deps.some((value,j) => value !== previous.deps[j])) {
        previous?.cleanup?.(); const cell = cells[i] = { deps }; effects.push(() => { cell.cleanup = fn(); });
      } },
  };
  react.useLayoutEffect = react.useEffect;
  const globals = { window, document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {}, getElementById() {} } };
  const viewerHook = load('src/components/common/usePhotoMediaViewer.ts', {
    react, './nativeDialogHistory': { hasTopNativeDialogHistory: () => false },
  }, globals);
  const post = (id, created_at, media = [], moment_date) => ({ id, room_id: 'ROOM', created_at, moment_date, caption: id, media_url: `${id}.jpg`, media });
  const recent = [post('new', '2026-10-05T12:00:00Z'), post('tapped', '2026-10-04T12:00:00Z', [
    { id: 'persisted-second-id', media_url: 'second.jpg', display_order: -1, frame_zoom: 1 },
  ])];
  const cached = [post('cached', '2026-10-01T12:00:00Z'), post('new', '2026-10-05T12:00:00Z')];
  const dependencies = { react, 'react/jsx-runtime': runtime,
    'lucide-react': new Proxy({}, { get: (_, name) => String(name) }),
    'framer-motion': { useReducedMotion: () => false },
    'react-router-dom': { Link: 'Link', useLocation: () => ({ pathname: '/app/home', search: '' }),
      useNavigate: () => (to, options) => navigations.push({ to, options }) },
    '../../components/common/usePhotoMediaViewer': viewerHook,
    '../../components/common/BootPresentationContext': { useReportHomePrepared: () => () => {} },
    '../../services/imageLoading': { isIOSWebKitImageEnvironment: () => ios, decodeImageElement() {}, markImageReady() {} },
    '../../services/posts': { getCloudinaryImageUrl(url, variant) { variants.push(variant); return `${url}?${variant}`; } },
    '../../utils/date': {}, '../../utils/memoryDisplay': memoryDisplay,
    '../../utils/sessionDataCache': { readSessionData(key) { assert.equal(key, 'memories:ROOM:self'); return { hit: cachedGallery, value: cached }; } },
    '../agenda/agendaOccurrenceSelectors': { deriveBoundedAgendaListOccurrences: () => [] },
    '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ userId: 'self', room: { room_id: 'ROOM' } }) },
    '../pwa/PwaUpdateProvider': { usePwaUpdate: () => ({ setHomeReady() {} }) },
    './useHomeData': { useHomeData: () => ({ posts: recent, postsStatus: 'ready', events: [], eventsStatus: 'ready',
      eventsWindowEnd: '2026-11-01', noteStatus: 'ready', monthlyGoalStatus: 'ready', sectionOrder: ['memories'] }) },
  };
  for (const [file, name] of [['../../components/common/Avatar','Avatar'], ['../../components/common/Brand','Brand'],
    ['../../components/common/ContentSkeleton','ContentSkeleton'], ['../../components/common/PageStatus','EmptyState'],
    ['../../components/motion/LoveMotion','PageTransition'], ['./HomeAgendaSmartCards','HomeAgendaSmartCards'],
    ['./HomeSection','HomeSection'], ['./RelationshipCardsCarousel','RelationshipCardsCarousel'],
    ['../memories/GalleryPhotoViewer','GalleryPhotoViewer']]) dependencies[file] = { [name]: name };
  const { HomePage } = load('src/features/home/HomePage.tsx', dependencies, globals);
  const render = () => {
    let attempts = 0;
    do { assert.ok(++attempts < 15); dirty = false; cursor = 0; output = HomePage({ bootReady: true }); effects.splice(0).forEach(fn => fn()); } while (dirty);
    return output;
  };
  const viewer = () => nodes(output).find(node => node.type === 'GalleryPhotoViewer').props;
  const clickPhoto = () => { nodes(output).find(node => node.props['aria-label'] === 'Abrir memória: tapped').props.onClick(); render(); };
  render();
  return { render, viewer, clickPhoto, window, history, initialHistory, navigations, variants };
}
for (const ios of [false,true]) for (const cachedGallery of [false,true]) {
  const app = fixture(ios,cachedGallery);
  app.clickPhoto();
  let viewer = app.viewer();
  assert.equal(viewer.isOpen, true); assert.equal(viewer.selection.photoId, 'tapped:primary');
  const selected = viewer.selection.photos.findIndex(photo => photo.id === viewer.selection.photoId);
  assert.ok(selected > 0, 'Clicking another thumbnail never defaults to the first photo');
  assert.equal(viewer.selection.photos[selected].imageUrl, 'tapped.jpg', 'Primary identity still targets the displayed image when display_order changes');
  assert.equal(viewer.selection.photos[selected - 1].id, 'persisted-second-id', 'Adjacent photos retain persisted display_order');
  assert.equal(viewer.selection.photos.filter(photo => photo.id === 'new:primary').length, 1, 'Recent/cache overlap is deduplicated');
  assert.equal(viewer.selection.photos.length, cachedGallery ? 4 : 3);
  assert.equal(viewer.selection.photos[selected].source, `tapped.jpg?${ios ? 'feed-cell' : 'feed-feature'}`);
  assert.equal(app.navigations.length, 0, 'Opening does not route to Memories');
  assert.equal(app.history.length, 2); viewer.onClose(); app.render();
  assert.equal(app.viewer().isOpen, false); assert.ok(app.viewer().selection, 'Selection is retained for the existing exit animation');
  app.viewer().onExitComplete(); app.render();
  assert.equal(app.viewer().selection, null); assert.equal(app.navigations.length, 0);
  assert.equal(app.history.at(-1), app.initialHistory);
  app.clickPhoto(); app.window.history.back(); app.render();
  assert.equal(app.viewer().isOpen, false, 'Native back closes the local viewer without leaving Home');
  app.viewer().onExitComplete(); app.render(); assert.equal(app.navigations.length, 0);
  app.clickPhoto(); app.viewer().onGoToMemory('persisted-second-id'); app.render();
  assert.equal(app.navigations.length, 0, 'Explicit menu navigation waits for the viewer exit');
  app.viewer().onExitComplete(); app.render();
  assert.equal(app.navigations[0].to, '/app/memories');
  assert.equal(app.navigations[0].options.state.photoId, 'tapped');
  assert.equal(app.navigations[0].options.state.memoryPhotoId, 'persisted-second-id');
}
// Exercise the actual requested-memory effect, keeping unrelated Memories UI out
// of the fixture. The new menu entry focuses the feed; existing deep links keep
// their old behavior for other callers.
const memoriesSource = fs.readFileSync(path.join(root, 'src/features/memories/MemoriesPage.tsx'), 'utf8');
const ast = ts.createSourceFile('MemoriesPage.tsx', memoriesSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
let requestedEffect;
function findEffect(node) {
  if (ts.isCallExpression(node) && node.expression.getText(ast) === 'useEffect'
    && node.arguments[0]?.getText(ast).includes('requestedId !== detailPostId')) requestedEffect = node.arguments[0].getText(ast);
  ts.forEachChild(node, findEffect);
}
findEffect(ast); assert.ok(requestedEffect);
for (const requestedPhotoId of [undefined,'real-extra-photo-id']) {
  const changes = {};
  const effect = vm.runInNewContext(`(${requestedEffect})`, {
    requestedId: 'post-id', detailPostId: 'post-id', requestedPhotoId,
    memories: { status: 'ready', items: [{ id: 'post-id', media_url: 'primary.jpg', media: [{ id: 'real-extra-photo-id', display_order: 1 }] }] },
    postMediaItems: memoryDisplay.postMediaItems, URLSearchParams, location: { pathname: '/app/memories', search: '' },
    setDetailPostId() {}, setRequestedMemoryMissing() {}, setFilter() {},
    setView: value => { changes.view = value; }, setSelectedPhotoId: value => { changes.selected = value; },
    setGalleryMemoryAnchor: value => { changes.anchor = value; }, navigate() {},
  });
  effect();
  if (requestedPhotoId) {
    assert.equal(changes.selected, null); assert.equal(changes.view, 'feed'); assert.equal(changes.anchor, 'memory-post-post-id');
  } else assert.equal(changes.selected, 'post-id:primary', 'Other callers retain their existing deep-link behavior');
}
console.log('PASS: Home uses GalleryPhotoViewer, exact initial photo ID, cached/adjacent order, iOS sources, animated close, native back and explicit feed focus');
