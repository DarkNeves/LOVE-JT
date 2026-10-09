interface DialogEntry {
  url: string;
  key: unknown;
  index: number;
  active: boolean;
  restoring: boolean;
  ownedToken?: string;
  ownedPopped?: boolean;
  onClose: () => void;
  isTop: () => boolean;
}

const entries: DialogEntry[] = [];
const replayed = new WeakSet<Event>();
let listening = false;
let sequence = 0;

export function isReplayedNavigation(event: Event) { return replayed.has(event); }
export function replayNativeNavigation() {
  const event = new PopStateEvent('popstate', { state: window.history.state });
  replayed.add(event);
  window.dispatchEvent(event);
}
export function hasDialogHistory() { return entries.length > 0; }
export function hasTopNativeDialogHistory() { return entries.some((entry) => entry.active && entry.isTop()); }

function forget(entry: DialogEntry) {
  const index = entries.indexOf(entry);
  if (index >= 0) entries.splice(index, 1);
  if (!entries.length && listening) {
    window.removeEventListener('popstate', handlePop, true);
    listening = false;
  }
}
function handlePop(event: PopStateEvent) {
  if (isReplayedNavigation(event)) return;
  const entry = entries.find((item) => item.restoring)
    ?? [...entries].reverse().find((item) => item.active && item.isTop())
    ?? [...entries].reverse().find((item) => !item.active && item.ownedToken);
  if (!entry) return;
  event.stopImmediatePropagation();
  if (entry.ownedToken) {
    if (window.history.state?.loveDialogBack === entry.ownedToken) { entry.ownedPopped = false; return; }
    entry.ownedPopped = true;
    if (entry.active) {
      entry.onClose();
      window.requestAnimationFrame(() => {
        if (entry.active && entry.ownedPopped) window.history.forward();
      });
    }
    else forget(entry);
    return;
  }
  if (entry.restoring && window.location.href === entry.url && event.state?.key === entry.key) {
    entry.restoring = false;
    if (!entry.active) forget(entry);
    return;
  }
  if (entry.restoring) {
    const index = window.history.state?.idx;
    if (Number.isInteger(index) && index !== entry.index) window.history.go(entry.index - index);
    return;
  }
  entry.restoring = true;
  // Restore the existing route entry without adding/replacing history entries.
  // Router never sees either POP, so the overlay remains mounted for its exit.
  const index = window.history.state?.idx;
  window.history.go(Number.isInteger(index) && entry.index !== index ? entry.index - index : 1);
  entry.onClose();
}

/** System back closes the top dialog using the same callback as its own button. */
export function registerNativeDialogBack(onClose: () => void, isTop = () => true) {
  const index = window.history.state?.idx;
  const entry: DialogEntry = { url: window.location.href, key: window.history.state?.key,
    index: Number.isInteger(index) ? index : 0, active: true, restoring: false, onClose, isTop };
  // A direct entry needs one same-URL step for the whole dialog stack.
  // Nested sheets restore that step; closing them must not pop the parent.
  if ((!Number.isInteger(index) || index === 0) && !entries.some(item => item.active && item.ownedToken)) {
    entry.ownedToken = `love-dialog:${++sequence}`;
    window.history.pushState({ ...window.history.state, loveDialogBack: entry.ownedToken }, '', entry.url);
  }
  entries.push(entry);
  if (!listening) {
    window.addEventListener('popstate', handlePop, true);
    listening = true;
  }
  return () => {
    if (!entry.active) return;
    entry.active = false;
    if (entry.restoring) return;
    if (entry.ownedToken && !entry.ownedPopped && window.history.state?.loveDialogBack === entry.ownedToken && window.location.href === entry.url) {
      window.history.back();
    } else forget(entry);
  };
}
