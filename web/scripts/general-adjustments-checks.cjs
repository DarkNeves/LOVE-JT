// Actual modules with simulated browser events; no account, server or network.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
function load(file, dependencies = {}, globals = {}) {
  const code = ts.transpileModule(fs.readFileSync(path.join(root, file), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, Date, URLSearchParams, ...globals, require(name) {
    assert.ok(name in dependencies, `Unexpected import: ${name}`); return dependencies[name];
  } });
  return exports;
}
class Surface {
  getBoundingClientRect() { return { width: this.clientWidth }; }
  style = {}; clientWidth = 390; classes = new Set(); captures = new Set(); listeners = new Map();
  classList = { add: (...values) => values.forEach((v) => this.classes.add(v)), remove: (...values) => values.forEach((v) => this.classes.delete(v)), contains: (v) => this.classes.has(v) };
  addEventListener(type, fn) { if (!this.listeners.has(type)) this.listeners.set(type, new Set()); this.listeners.get(type).add(fn); }
  removeEventListener(type, fn) { this.listeners.get(type)?.delete(fn); }
  setPointerCapture(id) { this.captures.add(id); }
  hasPointerCapture(id) { return this.captures.has(id); }
  releasePointerCapture(id) { this.captures.delete(id); }
  emit(type, props) { for (const fn of this.listeners.get(type) ?? []) fn({ type, cancelable: true, preventDefault() {}, ...props }); }
}
function swipeFixture(index = 1, reduced = false, ios = false) {
  const viewport = new Surface(), track = new Surface(), frames = new Map(), timers = new Map(); let sequence = 0, cleanup;
  const window = { requestAnimationFrame(fn) { frames.set(++sequence, fn); return sequence; }, cancelAnimationFrame(id) { frames.delete(id); },
    setTimeout(fn) { timers.set(++sequence, fn); return sequence; }, clearTimeout(id) { timers.delete(id); } };
  const commits = [];
  const { useGallerySwipe } = load('src/features/memories/useGallerySwipe.ts', { react: {
    useRef: (value) => ({ current: value }), useCallback: (fn) => fn, useLayoutEffect: (fn) => { cleanup = fn(); },
  }, '../../utils/device': { isIOSDevice: () => ios } }, { window });
  const navigate = useGallerySwipe({ current: viewport }, { current: track }, index, 5, true, reduced, (value) => commits.push(value));
  const finger = (x, y = 100, identifier = 1) => ({ clientX: x, clientY: y, identifier });
  const event = (type, x, time, y = 100) => viewport.emit(type, { timeStamp: time, touches: type === 'touchend' || type === 'touchcancel' ? [] : [finger(x, y)], changedTouches: [finger(x, y)] });
  const frame = () => { for (const [id, fn] of [...frames]) { frames.delete(id); fn(); } };
  const finish = () => track.emit('transitionend', { target: track, propertyName: 'transform' });
  return { viewport, track, commits, event, frame, finish, navigate, frames, timers, cleanup };
}
let swipe = swipeFixture();
swipe.event('touchstart', 300, 0); swipe.event('touchmove', 160, 200);
assert.equal(swipe.frames.size, 1); swipe.frame();
assert.equal(swipe.track.style.transform, 'translate3d(-530px, 0, 0)', 'Image follows the finger 1:1, exposing its neighbor');
assert.deepEqual(swipe.commits, [], 'No React/photo commit during drag');
swipe.event('touchend', 160, 220);
assert.match(swipe.track.style.transition, /transform \d+ms cubic-bezier/);
assert.equal(swipe.track.style.transform, 'translate3d(-780px, 0, 0)');
swipe.finish(); swipe.finish(); assert.deepEqual(swipe.commits, [2], 'Commit once after animated completion'); swipe.cleanup();
swipe = swipeFixture(); swipe.event('touchstart', 100, 0); swipe.event('touchmove', 123, 400); swipe.frame(); swipe.event('touchend', 123, 500);
assert.equal(swipe.track.style.transform, 'translate3d(-390px, 0, 0)', 'Short slow drag animates back'); swipe.finish(); assert.deepEqual(swipe.commits, []); swipe.cleanup();
swipe = swipeFixture(); swipe.event('touchstart', 100, 0); swipe.event('touchmove', 123, 20); swipe.frame(); swipe.event('touchend', 123, 30); swipe.finish();
assert.deepEqual(swipe.commits, [0], 'Short fast fling uses velocity'); swipe.cleanup();
swipe = swipeFixture(0); swipe.event('touchstart', 100, 0); swipe.event('touchmove', 280, 50); swipe.frame(); swipe.event('touchend', 280, 70); swipe.finish();
assert.deepEqual(swipe.commits, [], 'Outer edge cannot wrap to the other end'); swipe.cleanup();
swipe = swipeFixture(); swipe.event('touchstart', 280, 0); swipe.event('touchmove', 100, 30); swipe.frame(); swipe.event('touchcancel', 100, 40); swipe.finish();
assert.deepEqual(swipe.commits, []); swipe.viewport.classes.add('is-zoomed'); swipe.event('touchstart', 280, 60); swipe.event('touchmove', 100, 80); swipe.event('touchend', 100, 90);
swipe.navigate(1);
assert.deepEqual(swipe.commits, [], 'Zoom/pan cannot accidentally navigate'); swipe.cleanup();
assert.equal(swipe.frames.size, 0); assert.equal(swipe.timers.size, 0);
swipe = swipeFixture(1, true); swipe.navigate(1); assert.deepEqual(swipe.commits, [2], 'Reduced motion commits immediately'); swipe.cleanup();
swipe = swipeFixture(1, false, true);
swipe.event('touchstart', 300, 0); swipe.event('touchmove', 160, 200);
swipe.event('touchend', 160, 250);
assert.match(swipe.track.style.transition, /transform 2\d\dms cubic-bezier\(0.25, 0.8, 0.25, 1\)/, 'iPhone gets a longer, natural snap');
assert.equal(swipe.frames.size, 0, 'Final drag sample is committed before snap');
assert.deepEqual(swipe.commits, []); swipe.finish(); assert.deepEqual(swipe.commits, [2]); swipe.cleanup();

// Session LRU keeps visited bitmaps/slides, plus three ahead and one behind.
const refs = [], pendingEffects = [], imageInstances = []; let cursor = 0;
class FakeImage {
  constructor() { imageInstances.push(this); }
  naturalWidth = 800; _src = ''; requests = 0;
  set src(value) { this._src = value; if (value) this.requests++; } get src() { return this._src; }
  load() { this.onload?.(); }
  decode() { assert.fail('Buffer must not wait for decode'); }
}
const buffer = load('src/features/memories/useGalleryImageBuffer.ts', {
  react: { useRef(value) { return refs[cursor++] ??= { current: value }; }, useEffect(fn) { pendingEffects.push(fn); },
    useState(initial) { const slot = cursor++; const state = refs[slot] ??= { current: initial() };
      return [state.current, value => { state.current = value; }]; } },
  '../../services/imageLoading': { markImageReady() {} },
}, { Image: FakeImage });
const photos = Array.from({ length: 30 }, (_, i) => ({ id: String(i), source: `source-${i}` }));
let slides;
const renderBuffer = (index, active = true) => { cursor = 0; slides = buffer.useGalleryImageBuffer(photos, index, active); return pendingEffects.splice(0).map((fn) => fn()); };
const bufferCleanups = renderBuffer(1);
assert.deepEqual([...refs[0].current.keys()].sort(), ['0', '2', '3', '4']);
assert.equal(imageInstances.filter((image) => image.src).length, 2, 'Only two background requests start together');
for (let n = 0; n < 5; n++) for (const entry of refs[0].current.values()) if (entry.status === 'loading') entry.image.load();
assert.equal([...refs[0].current.values()].filter((entry) => entry.status === 'ready').length, 4);
renderBuffer(2); const photo2 = refs[0].current.get('2').image;
renderBuffer(3); assert.ok(slides.includes(2), 'Viewed photo stays mounted beyond immediate previous');
renderBuffer(4); assert.ok(slides.includes(2));
renderBuffer(2); assert.equal(refs[0].current.get('2').image, photo2);
assert.equal(photo2.requests, 1, 'Revisiting does not assign src or start another request');
for (let index = 3; index < 24; index++) {
  renderBuffer(index);
  assert.ok(refs[0].current.size <= 10 && slides.length <= 10, 'Session memory is bounded');
  for (const position of [index - 1, index + 1, index + 2, index + 3]) assert.ok(refs[0].current.has(String(position)));
}
assert.equal(refs[0].current.has('2'), false, 'Least recently viewed bitmap evicted at the limit');
assert.equal(slides.includes(2), false, 'Eviction also releases the rendered image');
assert.equal(photo2.src, '');
renderBuffer(23, false); assert.equal(refs[0].current.size, 0);
bufferCleanups.forEach((cleanup) => cleanup?.());

// Download gets file MIME on iPhone, original MIME on Android, never share.
const downloads = [], createdBlobs = []; let shares = 0, platform = 'iPhone';
const navigator = { get userAgent() { return platform; }, platform: '', maxTouchPoints: 1, share() { shares++; } };
const device = load('src/utils/device.ts', {}, { navigator });
const actions = load('src/features/memories/memoryImageActions.ts', { '../../utils/device': device }, { navigator, Blob,
  URL: { createObjectURL(blob) { createdBlobs.push(blob); return 'blob:download'; }, revokeObjectURL() {} },
  document: { createElement() { return { click() { downloads.push({ name: this.download, type: this.type, href: this.href }); }, remove() {} }; }, body: { appendChild() {} } },
  window: { setTimeout(fn) { fn(); } }, fetch: async () => ({ ok: true, blob: async () => new Blob(['image'], { type: 'image/jpeg' }) }),
});
actions.triggerImageDownload({ blob: new Blob(['photo'], { type: 'image/jpeg' }), filename: 'photo.jpg', mime: 'image/jpeg' });
assert.equal(createdBlobs[0].type, 'application/octet-stream'); assert.equal(downloads[0].name, 'photo.jpg');
platform = 'Android'; actions.triggerImageDownload({ blob: new Blob(['photo'], { type: 'image/jpeg' }), filename: 'photo.jpg', mime: 'image/jpeg' });
assert.equal(createdBlobs[1].type, 'image/jpeg');

const jsx = (type, props, key) => ({ type, props, key });
function walk(node, predicate) {
  if (!node || typeof node !== 'object') return null;
  if (predicate(node)) return node;
  for (const child of [node.props?.children].flat(Infinity)) { const found = walk(child, predicate); if (found) return found; }
  return null;
}
const icons = new Proxy({}, { get: (_, name) => String(name) });
const react = { memo: (fn) => fn, useRef: (value) => ({ current: value }), useEffect() {}, useMemo: (fn) => fn(), useCallback: (fn) => fn };
const creationEffects = [], categoryPreparations = [], exitTimers = [];
const shared = { react, 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'fragment' }, 'react-dom': { createPortal: (node) => node }, 'lucide-react': icons, 'framer-motion': { useReducedMotion: () => false } };
const creation = load('src/features/create/CreateTogetherPage.tsx', { ...shared,
  react: { ...react, useEffect(fn) { creationEffects.push(fn); } },
  'react-router-dom': {}, '../../components/common/PageHeader': {}, '../../components/common/useDialogFocus': { useDialogFocus() {} },
  '../../components/motion/LoveMotion': { TapCard: 'card' }, '../../utils/sessionDataCache': {}, '../agenda/agendaData': {}, '../agenda/EventComposerModal': {}, '../agenda/useAgendaReminders': {},
  '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ room: { room_id: 'room' }, userId: 'user' }) },
  '../finance/FinanceTransactionSheet': { FinanceTransactionSheet: 'finance-form' }, '../finance/openFinanceComposer': { openFinanceComposer() { assert.fail('Quick create must exit first'); } },
  '../finance/useFinanceCategories': { useFinanceCategories(room, user, enabled) { if (enabled) categoryPreparations.push({ room, user }); } },
}, { document: { body: {} }, window: { matchMedia: () => ({ matches: false }),
  setTimeout(fn, duration) { exitTimers.push({ fn, duration }); return exitTimers.length; }, clearTimeout() {} } });
let selected;
const createTree = creation.QuickCreateSheet({ isOpen: true, isClosing: false, onAction: (action) => selected = action });
const financeButton = walk(createTree, (node) => node.type === 'button' && walk(node, (child) => child.props?.children === 'Lançar gasto ou entrada'));
assert.ok(financeButton); financeButton.props.onClick(); assert.equal(selected, 'finance');
assert.equal(walk(createTree, (node) => node.type === 'finance-form'), null, 'No finance sheet underneath the creation layer');
assert.equal(categoryPreparations.length, 0, 'No finance preparation until selected');
creationEffects.splice(0).forEach(fn => fn());
let handoffs = 0;
const closingCreation = creation.QuickCreateSheet({ isOpen: true, isClosing: true, financeHandoff: true,
  onExitComplete: () => { handoffs++; } });
assert.equal(categoryPreparations.length, 1, 'Categories prepare while the creation sheet exits');
assert.equal(walk(closingCreation, (node) => node.type === 'finance-form'), null, 'Preparation never mounts another sheet');
assert.ok(closingCreation.props.className.includes('is-finance-handoff'));
const closingCleanups = creationEffects.splice(0).map(fn => fn());
assert.equal(exitTimers[0].duration, 200, 'Short fallback is a safeguard, not the normal handoff');
assert.equal(handoffs, 0, 'Finance waits until the preceding sheet clears');
const closingPanel = walk(closingCreation, node => node.props?.className === 'bottom-sheet quick-create-sheet');
const panelTarget = {};
closingPanel.props.onAnimationEnd({ target: panelTarget, currentTarget: panelTarget, animationName: 'quick-create-sheet-exit' });
assert.equal(handoffs, 1, 'Actual CSS completion immediately hands off, without waiting for a timer');
closingCleanups.forEach(fn => fn?.());

// Render/click the real Home card and ensure a local popup, without a Link.
const cells = []; let stateCursor = 0;
const popupReact = { ...react, useState(initial) { const i = stateCursor++; if (!(i in cells)) cells[i] = typeof initial === 'function' ? initial() : initial;
  if (cells[i]?.status === 'loading') cells[i] = { status: 'ready', intervals: [] };
  return [cells[i], (value) => { cells[i] = typeof value === 'function' ? value(cells[i]) : value; }]; } };
const dates = load('src/utils/date.ts');
const specialCard = { id: 'special', kind: 'special-date', title: 'Nosso aniversário', eyebrow: 'PRÓXIMA DATA ESPECIAL', detail: '10 de outubro', target: { kind: 'special-date', item: { date: '2026-10-10', title: 'Nosso aniversário', categoryId: 'anniversary' } } };
const home = load('src/features/home/HomeAgendaSmartCards.tsx', { ...shared, react: popupReact,
  'react-router-dom': { Link: 'link' }, '../../components/common/Modal': { Modal: 'modal' }, '../../utils/date': dates,
  '../../utils/coupleAvailability': { createLocalDayAvailabilityRange: () => ({ start: '2026-10-05T04:00:00Z', end: '2026-10-06T04:00:00Z' }), calculateCoupleAvailability: () => ({}) },
  '../../utils/sessionDataCache': {}, '../../services/AppServicesProvider': { useAppServices: () => ({ calendar: {} }) },
  '../agenda/agendaOccurrenceSelectors': { deriveBoundedAgendaOccurrenceDataset: () => ({ candidateOccurrences: [] }) },
  '../agenda/AgendaEventVisual': { eventCategoryDetails: () => ({ Icon: 'heart' }) },
  '../auth/SessionBootstrapProvider': { useSessionBootstrap: () => ({ room: { room_id: 'room' }, user: { timezone: 'America/Manaus' } }) },
  '../agenda/agendaDomainSelectors': { deriveAgendaSpecialDates: () => [], agendaSpecialDatePath: () => 'should-not-navigate' },
  './homeAgendaCardSelector': { selectHomeAgendaSmartCards: () => [specialCard] },
});
assert.equal(home.specialDatePopupDetails(specialCard, '2026-10-05').days, 5);
assert.equal(home.specialDatePopupDetails(specialCard, '2026-10-10').days, 0);
const eventCard = { ...specialCard, target: { kind: 'event', event: { start_time: '2026-10-11T01:00:00Z', start_timezone: 'America/Manaus' } } };
assert.equal(home.specialDatePopupDetails(eventCard, '2026-10-05').days, 5, 'Event timezone determines the date');
const renderHome = () => { stateCursor = 0; return home.HomeAgendaSmartCards({ events: [], eventsWindowEnd: '2026-11-01T00:00:00Z' }); };
let homeTree = renderHome();
assert.equal(walk(homeTree, (node) => node.type === 'link'), null);
walk(homeTree, (node) => node.type === 'button').props.onClick(); homeTree = renderHome();
assert.equal(walk(homeTree, (node) => node.type === 'modal').props.isOpen, true);
walk(homeTree, (node) => node.type === 'modal').props.onClose(); homeTree = renderHome();
assert.equal(walk(homeTree, (node) => node.type === 'modal').props.isOpen, false);

platform = 'iPhone';
actions.downloadImageCollection(['photo-a', 'photo-b'], '2026-10-05', 'memoria').then(async () => {
  assert.equal(shares, 0, 'Multi-photo download never calls the iPhone share sheet');
  assert.equal(downloads.length, 4);
  const nativeCalls = [];
  await actions.downloadImage('https://res.cloudinary.com/photo.jpg', '2026-10-05', 'memoria', {
    photoId: 'real-photo-id', async createUrl(id, kind) { nativeCalls.push({ id, kind }); return 'https://backend.test/media-download/signed-ticket'; },
  });
  assert.equal(nativeCalls[0].id, 'real-photo-id');
  assert.equal(downloads.at(-1).href, 'https://backend.test/media-download/signed-ticket', 'iPhone navigates to the attachment endpoint');
  assert.equal(createdBlobs.length, 4, 'Native download creates no original-image Blob');

  // Native ticket is scoped, signed, expires, and rechecks access before fetching.
  let allowed = true, accountAllowed = true, upstreamCalls = 0, now = Date.now();
  class DownloadClock extends Date { static now() { return now; } }
  const photoId = '11111111-1111-4111-8111-111111111111';
  const media = load('../backend/src/services/mediaDownloadService.ts', {
    'node:crypto': require('node:crypto'),
    '../domain/projectAccess': { async hasPrivateProjectAccess(user) { return accountAllowed && user === 'self'; } },
    '../models/mediaDownloadModel': { async findAccessibleImage(id, kind, user) {
      return allowed && id === photoId && kind === 'memoria' && user === 'self'
        ? 'https://res.cloudinary.com/test-cloud/image/upload/v1/photo.jpg' : null;
    } },
  }, { Buffer, URL, Date: DownloadClock, process: { env: { CLOUDINARY_CLOUD_NAME: 'test-cloud', MEDIA_DOWNLOAD_SECRET: 'test-key-'.repeat(8) } },
    fetch: async (url, options) => { upstreamCalls++; assert.equal(options.redirect, 'error');
      assert.ok(url.startsWith('https://res.cloudinary.com/test-cloud/'));
      return new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/jpeg' } }); } });
  await assert.rejects(media.createDownloadTicket(photoId, 'memoria', 'other'));
  await assert.rejects(media.createDownloadTicket('https://example.com/image.jpg', 'memoria', 'self'));
  for (const url of ['https://example.com/a.jpg', 'http://res.cloudinary.com/test-cloud/image/upload/a.jpg',
    'https://res.cloudinary.com/other-cloud/image/upload/a.jpg', 'https://user:pass@res.cloudinary.com/test-cloud/image/upload/a.jpg']) {
    assert.throws(() => media.validateDownloadSource(url));
  }
  const issued = await media.createDownloadTicket(photoId, 'memoria', 'self');
  const ticket = issued.path.slice('/media-download/'.length);
  assert.throws(() => media.readDownloadTicket(`${ticket.slice(0, -1)}!`));
  allowed = false;
  await assert.rejects(media.fetchDownload(ticket, new AbortController().signal));
  assert.equal(upstreamCalls, 0, 'Revoked membership prevents fetching');
  allowed = true;
  accountAllowed = false;
  await assert.rejects(media.fetchDownload(ticket, new AbortController().signal));
  assert.equal(upstreamCalls, 0, 'A valid ticket does not bypass the owner allowlist');
  accountAllowed = true;
  const downloaded = await media.fetchDownload(ticket, new AbortController().signal);
  assert.equal(downloaded.mime, 'image/jpeg');
  assert.match(downloaded.filename, /^[a-z0-9-]+\.jpg$/);
  const { Writable } = require('node:stream');
  class DownloadResponse extends Writable {
    headers = new Map(); chunks = [];
    setHeader(name, value) { this.headers.set(name, value); }
    _write(chunk, _encoding, done) { this.chunks.push(chunk); done(); }
  }
  const endpoint = load('../backend/src/controllers/mediaDownloadController.ts', {
    'node:stream': require('node:stream'), 'node:stream/promises': require('node:stream/promises'),
    '../services/mediaDownloadService': media,
  }, { AbortController, setTimeout, clearTimeout });
  const response = new DownloadResponse();
  await endpoint.downloadMedia({ params: { ticket } }, response, error => assert.fail(String(error)));
  assert.equal(response.headers.get('Content-Type'), 'image/jpeg');
  assert.match(response.headers.get('Content-Disposition'), /^attachment; filename="[a-z0-9-]+\.jpg"$/);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
  assert.deepEqual([...Buffer.concat(response.chunks)], [1, 2, 3], 'Backend streams actual image bytes');
  now += 61_000; assert.throws(() => media.readDownloadTicket(ticket));
  console.log('PASS: Android/iPhone gallery gestures, bounded cache, quick finance handoff, native attachment helper, scoped/expiring download tickets, Cloudinary allowlist and revoked-access guard');
}).catch((error) => { console.error(error); process.exitCode = 1; });
