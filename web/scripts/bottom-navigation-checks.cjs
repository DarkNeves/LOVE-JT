const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const tabs = [...read('src/components/navigation/mainTabs.ts').matchAll(/path:\s*'([^']+)'/g)].map((match) => ({ path: match[1], icon: 'icon' }));
let effect, cleanup, observer, location = { pathname: '/app/home' }, quickCreates = 0;
const classes = new Set(), mutations = [];
const dock = { classList: {
  remove(name) { classes.delete(name); },
  toggle(name, enabled) { mutations.push(enabled); if (enabled) classes.add(name); else classes.delete(name); },
} };
const listeners = new Map(), frames = new Map(); let frameId = 0, scrollRangeReads = 0;
const window = {
  scrollY: 0, innerHeight: 700,
  addEventListener(type, fn, options) { assert.equal(options.passive, true); listeners.set(type, fn); },
  removeEventListener(type, fn) { if (listeners.get(type) === fn) listeners.delete(type); },
  requestAnimationFrame(fn) { frames.set(++frameId, fn); return frameId; },
  cancelAnimationFrame(id) { frames.delete(id); },
};
class HTMLElement {}
class HTMLInputElement extends HTMLElement {}
class HTMLTextAreaElement extends HTMLElement {}
class HTMLSelectElement extends HTMLElement {}
let modal = false;
const document = { body: {}, activeElement: null, scrollingElement: { get scrollHeight() { scrollRangeReads++; return 2700; } }, querySelector() { return modal ? {} : null; } };
class ResizeObserver { constructor(fn) { this.fn = fn; observer = this; } observe() {} disconnect() { this.disconnected = true; } }
const jsx = (type, props, key) => ({ type, props, key });
const dependencies = {
  react: { useRef: () => ({ current: dock }), useEffect: (fn) => { effect = fn; } },
  'react/jsx-runtime': { jsx, jsxs: jsx },
  'lucide-react': { CirclePlus: 'plus' },
  'react-router-dom': { NavLink: 'link', useLocation: () => location },
  './mainTabs': { MAIN_TABS: tabs },
  '../../utils/device': { isIOSDevice: () => false },
};
const exportsObject = {};
vm.runInNewContext(ts.transpileModule(read('src/components/navigation/BottomNavigation.tsx'), {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
}).outputText, { exports: exportsObject, require(name) { assert.ok(name in dependencies, name); return dependencies[name]; },
  window, document, ResizeObserver, HTMLElement, HTMLInputElement, HTMLTextAreaElement, HTMLSelectElement });
const render = () => exportsObject.BottomNavigation({ isQuickCreateOpen: false, onQuickCreate: () => quickCreates++ });
const tree = render(); cleanup = effect();
const flush = () => { for (const [id, fn] of [...frames]) { frames.delete(id); fn(); } };
const scroll = (y) => { window.scrollY = y; listeners.get('scroll')(); flush(); };
const docked = () => classes.has('is-docked');
assert.equal(docked(), false, 'Starts floating at the top');
scroll(10); scroll(17); assert.equal(docked(), false, 'Small movement does not dock');
scroll(20); assert.equal(docked(), true, 'Accumulated downward intent docks');
scroll(18); scroll(20); scroll(17); assert.equal(docked(), true, 'Direction jitter does not flicker');
scroll(12); scroll(7); assert.equal(docked(), false, 'Top always floats');
scroll(100); scroll(95); assert.equal(docked(), true);
scroll(87); assert.equal(docked(), false, 'Upward threshold floats away from the top');
scroll(1980); assert.equal(docked(), true);
scroll(2080); scroll(2000); assert.equal(docked(), true, 'iPhone bottom overscroll cannot falsely reverse direction');
scroll(-80); scroll(0); assert.equal(docked(), false, 'Top overscroll stays floating');
modal = true; scroll(100); assert.equal(docked(), false, 'Modal scroll cannot move the button');
modal = false; document.activeElement = new HTMLInputElement(); scroll(180); assert.equal(docked(), false);
document.activeElement = null; scroll(220); assert.equal(docked(), true);
assert.equal(scrollRangeReads, 1, 'No scroll-range layout reads during scrolling');
observer.fn(); assert.equal(scrollRangeReads, 2, 'Content resize refreshes the cached range');
window.scrollY = 240;
listeners.get('scroll')(); listeners.get('scroll')(); assert.equal(frames.size, 1, 'One RAF per scroll burst');
flush();
const [nav, plus] = tree.props.children;
assert.deepEqual(Array.from(nav.props.children, (item) => item.props.to), tabs.map((item) => item.path), 'Physical tab order and routes are unchanged');
plus.props.onClick(); assert.equal(quickCreates, 1, 'Docked + retains the global create callback');
assert.equal(plus.props['aria-haspopup'], 'dialog');
cleanup(); assert.equal(listeners.size, 0); assert.equal(frames.size, 0); assert.equal(observer.disconnected, true);
location = { pathname: '/app/memories' }; render(); cleanup = effect();
assert.equal(docked(), false, 'Route change resets without inheriting previous direction'); cleanup();
console.log('PASS: docking thresholds, jitter, iPhone overscroll, modal/editor guards, cached geometry, single RAF, original tabs/+ action and cleanup');
