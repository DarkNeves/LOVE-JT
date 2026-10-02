export type HomeSectionId = 'smart-summary' | 'memories' | 'agenda' | 'note' | 'monthly-goal';
export type HomeActivitySectionId = Exclude<HomeSectionId, 'smart-summary'>;

export interface HomeActivity {
  section: HomeActivitySectionId;
  occurredAt: number;
}

export const HOME_ACTIVITY_WINDOW_MS = 5 * 60 * 1000;

const activityEventName = 'love-jt:home-activity';

function storageKey(roomId: string) {
  return `home-activity:${roomId}`;
}

export function readHomeActivity(roomId: string): HomeActivity | null {
  try {
    const value = window.sessionStorage.getItem(storageKey(roomId));
    if (!value) return null;
    const parsed = JSON.parse(value) as Partial<HomeActivity>;
    if (
      !['memories', 'agenda', 'note', 'monthly-goal'].includes(parsed.section ?? '')
      || typeof parsed.occurredAt !== 'number'
      || !Number.isFinite(parsed.occurredAt)
    ) return null;
    return parsed as HomeActivity;
  } catch {
    return null;
  }
}

export function markHomeActivity(roomId: string, section: HomeActivitySectionId, occurredAt = Date.now()) {
  const activity = { section, occurredAt: Number.isFinite(occurredAt) ? occurredAt : Date.now() };
  const current = readHomeActivity(roomId);
  if (current && current.occurredAt > activity.occurredAt) return;
  try {
    window.sessionStorage.setItem(storageKey(roomId), JSON.stringify(activity));
  } catch {
    // Realtime updates still reach an open Home page when storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(activityEventName, { detail: { roomId } }));
}

export function subscribeToHomeActivity(roomId: string, onChange: () => void) {
  const handleChange = (event: Event) => {
    if ((event as CustomEvent<{ roomId?: string }>).detail?.roomId === roomId) onChange();
  };
  window.addEventListener(activityEventName, handleChange);
  return () => window.removeEventListener(activityEventName, handleChange);
}
