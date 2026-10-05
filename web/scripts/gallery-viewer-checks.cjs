const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, dependencies, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, ...globals, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } });
  return exports;
}
class Surface {
  listeners = new Map(); style = {}; clientWidth = 390; clientHeight = 700;
  classList = { toggle() {} }; captures = new Set();
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  getBoundingClientRect() { return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight }; }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  emit(type, props) { for (const fn of this.listeners.get(type) ?? []) fn({ type, cancelable: true, preventDefault() {}, stopPropagation() {}, ...props }); }
}
const window = new Surface(); let frame = 0; const frames = new Map();
window.requestAnimationFrame = (fn) => { frames.set(++frame, fn); return frame; };
window.cancelAnimationFrame = (id) => frames.delete(id);
const flush = () => { for (const [id, fn] of [...frames]) { frames.delete(id); fn(); } };
const geometry = load('src/utils/pinchGeometry.ts', {});
let ios = false;
const zoomTransform = load('src/utils/mediaZoomTransform.ts', { './device': { isIOSDevice: () => ios } });
const effects = [];
const { useMemoryViewerGestures } = load('src/features/memories/useMemoryViewerGestures.ts', {
  react: { useRef: (value) => ({ current: value }), useLayoutEffect: (fn) => effects.push(fn()) },
  '../../utils/pinchGeometry': geometry,
  '../../utils/mediaZoomTransform': zoomTransform,
}, { window });
const viewport = new Surface(), image = new Surface(); image.naturalWidth = 1200; image.naturalHeight = 800;
const swipes = [];
useMemoryViewerGestures({ current: viewport }, { current: image }, true, { photoId: 'real-id', onSwipe: (direction) => swipes.push(direction) });
flush();
assert.equal(image.style.width, '390px');
assert.equal(image.style.height, '260px');
const finger = (identifier, clientX, clientY = 100) => ({ identifier, clientX, clientY });
function swipe(from, to) {
  viewport.emit('touchstart', { touches: [from] });
  viewport.emit('touchmove', { touches: [to] });
  viewport.emit('touchend', { touches: [], changedTouches: [to] });
}
swipe(finger(1, 280), finger(1, 100));
swipe(finger(2, 100), finger(2, 280));
assert.deepEqual(swipes, [1, -1], 'Horizontal touch swipes go both directions');
swipe(finger(3, 100), finger(3, 120));
swipe(finger(4, 100), finger(4, 200, 300));
assert.equal(swipes.length, 2, 'Taps and vertical/diagonal drags never change photo');
viewport.emit('touchstart', { touches: [finger(5, 280)] });
viewport.emit('touchcancel', { touches: [] });
viewport.emit('touchend', { touches: [], changedTouches: [finger(5, 100)] });
assert.equal(swipes.length, 2, 'Canceled touch never navigates');
viewport.emit('touchstart', { touches: [finger(6, 100), finger(7, 200)] });
viewport.emit('touchend', { touches: [finger(6, 100)], changedTouches: [finger(7, 200)] });
viewport.emit('touchend', { touches: [], changedTouches: [finger(6, 300)] });
assert.equal(swipes.length, 2, 'Remaining finger after pinch cannot trigger swipe');
ios = true;
viewport.emit('touchstart', { touches: [finger(6, 100), finger(7, 200)] });
viewport.emit('touchmove', { touches: [finger(6, 50), finger(7, 250)] }); flush();
assert.match(image.style.transform, /^translate\(.*scale\(2\)$/, 'iOS keeps zoom/pan on a 2D bitmap transform');
viewport.emit('touchend', { touches: [], changedTouches: [finger(6, 50), finger(7, 250)] }); flush();
assert.match(image.style.transform, /scale\(2\)$/, 'Zoom persists after fingers leave without replacing the image');
viewport.emit('dblclick', {}); flush();
assert.equal(image.style.transform, 'translate(0px, 0px) scale(1)', 'Reset returns to center on iOS');
ios = false;
viewport.emit('dblclick', {}); flush();
swipe(finger(8, 280), finger(8, 100));
assert.equal(swipes.length, 2, 'Zoomed photo pans instead of navigating');
viewport.emit('dblclick', {}); flush();
viewport.emit('pointerdown', { pointerType: 'mouse', button: 0, pointerId: 9, clientX: 280, clientY: 100 });
viewport.emit('pointerup', { pointerType: 'mouse', pointerId: 9, clientX: 100, clientY: 100 });
assert.deepEqual(swipes, [1, -1, 1], 'Desktop drag uses the same navigation');
effects.splice(0).forEach((cleanup) => cleanup?.());
assert.equal([...viewport.listeners.values()].reduce((sum, set) => sum + set.size, 0), 0, 'All gesture listeners released');
assert.equal(frames.size, 0);

// Run the real shared feed pinch with a cached resource whose cloned <img> is
// not painted yet. The original must remain visible until that resource loads.
{
  class FeedNode extends Surface {
    children = []; attributes = new Map(); classes = new Set(); scrollLeft = 0; scrollTop = 0; offsetWidth = 390;
    style = { setProperty(name, value) { this[name] = value; }, getPropertyValue(name) { return this[name] || ''; },
      getPropertyPriority() { return ''; }, removeProperty(name) { delete this[name]; } };
    classList = { add: name => this.classes.add(name), remove: name => this.classes.delete(name) };
    contains(node) { return node === this || this.children.some(child => child.contains(node)); }
    append(node) { this.children.push(node); node.parentElement = this; }
    remove() { this.parentElement.children = this.parentElement.children.filter(node => node !== this); }
    setAttribute(name, value) { this.attributes.set(name, value); }
    removeAttribute(name) { this.attributes.delete(name); }
    querySelectorAll() { return this.children.filter(child => child.isImage); }
    scrollTo({ left, top }) { this.scrollLeft = left; this.scrollTop = top; }
    dispatchEvent() {}
    complete = false; naturalWidth = 0;
    cloneNode() { const clone = new FeedNode(); clone.isImage = true; clone.src = this.src; return clone; }
  }
  const body = new FeedNode(), root = new FeedNode(), tile = new FeedNode(), original = new FeedNode();
  root.append(body); body.append(tile); tile.append(original);
  original.isImage = true; original.complete = true; original.naturalWidth = 1200;
  original.currentSrc = 'https://example.test/already-rendered.jpg'; original.src = 'https://example.test/fallback.jpg';
  original.offsetLeft = 0; original.offsetTop = 0;
  const document = new FeedNode(); Object.assign(document, { body, documentElement: root, createElement: () => new FeedNode() });
  Object.assign(window, { innerWidth: 390, setTimeout: () => 1, clearTimeout() {}, matchMedia: () => ({ matches: false }),
    getComputedStyle: () => ({ opacity: '1', width: '390px', height: '260px', borderRadius: '18px', backgroundColor: 'blue',
      overflowX: 'visible', overflowY: 'visible', borderLeftWidth: '0', borderRightWidth: '0',
      objectFit: 'cover', objectPosition: 'center', transform: 'none', transformOrigin: 'center', getPropertyValue: () => '' }) });
  let cleanup;
  const jsx = (type, props) => ({ type, props });
  const { ProfileFeedPinchZoom } = load('src/features/profile/ProfileFeedPinchZoom.tsx', {
    react: { useRef: () => ({ current: tile }), useEffect: fn => { cleanup = fn(); } },
    'react/jsx-runtime': { jsx, jsxs: jsx }, '../../utils/pinchGeometry': geometry,
    '../../utils/mediaZoomTransform': zoomTransform,
  }, { window, document, Node: FeedNode, CustomEvent: class { constructor(type, init) { this.type = type; Object.assign(this, init); } } });
  ProfileFeedPinchZoom({ mediaKey: 'real-photo-id' });
  ios = true;
  const contacts = [100,200].map((clientX, identifier) => ({ identifier, clientX, clientY: 100, target: original }));
  const touch = props => ({ preventDefault() {}, stopPropagation() {}, ...props });
  tile.emit('touchstart', touch({ touches: contacts }));
  const presentation = body.children.find(child => child !== tile), clone = presentation.children[0];
  assert.equal(clone.src, original.currentSrc, 'Pinch freezes the actual cached resource rather than selecting another src');
  assert.equal(clone.loading, 'eager'); assert.equal(clone.decoding, 'sync');
  assert.equal(tile.classes.has('is-pinching'), false, 'Unready clone never hides the painted original');
  assert.equal(presentation.style.visibility, 'hidden');
  clone.complete = true; clone.naturalWidth = 1200; clone.emit('load', {});
  assert.equal(presentation.style.visibility, 'visible'); assert.equal(tile.classes.has('is-pinching'), true);
  document.emit('touchmove', touch({ touches: contacts.map((contact,i) => ({ ...contact, clientX: i ? 250 : 50 })) })); flush();
  assert.match(presentation.style.transform, /^translate\(.*scale\(2\)$/, 'Shared feed uses the same iOS render path');
  cleanup(); assert.equal(tile.classes.has('is-pinching'), false); assert.equal(body.children.length, 1);
  assert.equal(frames.size, 0, 'Unmount during pinch releases the presentation and animation frame');
  ios = false;
}

// Run the actual shared action hook through asynchronous photo changes.
async function checkActions() {
  const cells = [], dependencies = [], cleanups = [], layout = []; let cursor = 0;
  const react = {
    useRef(value) { const i = cursor++; return cells[i] ??= { current: value }; },
    useState(value) { const i = cursor++; if (!(i in cells)) cells[i] = value; return [cells[i], (next) => { cells[i] = next; }]; },
    useLayoutEffect(fn, deps) { const i = cursor++; if (!dependencies[i] || deps.some((value, j) => value !== dependencies[i][j])) {
      dependencies[i] = deps; layout.push(() => { cleanups[i]?.(); cleanups[i] = fn(); });
    } },
  };
  let prepares = 0, resolvePending; const downloads = [], shares = [];
  const { useMemoryPhotoActions } = load('src/features/memories/useMemoryPhotoActions.ts', {
    react,
    '../../services/AppServicesProvider': { useAppServices: () => ({ cloudinary: {} }) },
    '../../utils/device': { isIOSDevice: () => false },
    '../../utils/imageFileShare': { canShareFile: () => true, shareImageFile: async (file) => shares.push(file), isCanceledShare: () => false, isUnsupportedShare: () => false },
    './memoryImageActions': {
      prepareImageDownload(url) { prepares++; return new Promise((resolve) => { resolvePending = resolve; }); },
      triggerImageDownload(image) { downloads.push(image.filename); },
    },
  }, { AbortController, File });
  const photo = (id) => ({ id, imageUrl: id, dateValue: '2026-10-05', kind: 'memoria', position: 0 });
  const render = (id, active = true) => { cursor = 0; const result = useMemoryPhotoActions(photo(id), active); layout.splice(0).forEach((fn) => fn()); return result; };
  let actions = render('a');
  const stale = actions.runAction('download');
  actions = render('b');
  resolvePending({ blob: new Blob(['a']), filename: 'a.jpg', mime: 'image/jpeg' }); await stale;
  assert.deepEqual(downloads, [], 'Swiping discards a stale in-flight photo action');
  const download = actions.runAction('download');
  resolvePending({ blob: new Blob(['b']), filename: 'b.jpg', mime: 'image/jpeg' }); await download;
  assert.deepEqual(downloads, ['b.jpg']);
  await actions.runAction('share');
  assert.equal(prepares, 2, 'Download and share reuse the selected photo blob');
  assert.equal(shares[0].name, 'b.jpg');
  render('b', false); await actions.runAction('download');
  assert.equal(downloads.length, 1, 'Closing disables photo actions during exit');
  cleanups.forEach((fn) => fn?.());
}
checkActions().then(() => console.log('PASS: gallery swipe, gesture cancellation, pinch isolation, centering, cleanup and shared action races')).catch((error) => { console.error(error); process.exitCode = 1; });
