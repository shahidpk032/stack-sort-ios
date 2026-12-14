/** Tiny localStorage wrapper. Never throws (private mode / quota safe). */
const PREFIX = 'stacksort.';

export const store = {
  get(key, fallback = null) {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch { return fallback; }
  },
  set(key, value) {
    try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); return true; } catch { return false; }
  },
  remove(key) {
    try { localStorage.removeItem(PREFIX + key); } catch { /* ignore */ }
  },
};

export const DEFAULT_PROFILE = {
  best: 0,                 // best score (classic + commute)
  coins: 0,
  games: 0,                // lifetime completed games (game overs)
  themes: ['dubai'],       // owned themes
  theme: 'dubai',
  muted: false,
  vibrate: true,
  seenHowTo: false,
  daily: { last: '', streak: 0, best: {} },
};

export function loadProfile() {
  const saved = store.get('profile', {}) || {};
  const p = { ...structuredClone(DEFAULT_PROFILE), ...saved };
  p.daily = { ...DEFAULT_PROFILE.daily, ...(saved.daily || {}) };
  if (!p.themes.includes('dubai')) p.themes.unshift('dubai');
  return p;
}
export const saveProfile = (p) => store.set('profile', p);
