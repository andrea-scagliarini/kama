const STORAGE_PREFIX = 'bb_manager_offline_v1_';
const META_LAST_SAVED_KEY = `${STORAGE_PREFIX}last_saved_at`;

export function loadOfflineState<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${key}`);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as T;
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function saveOfflineState<T>(key: string, value: T): boolean {
  if (typeof window === 'undefined') return false;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${key}`, JSON.stringify(value));
    window.localStorage.setItem(META_LAST_SAVED_KEY, new Date().toISOString());
    return true;
  } catch {
    return false;
  }
}

export function getLastOfflineSyncLabel(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const iso = window.localStorage.getItem(META_LAST_SAVED_KEY);
    if (!iso) return null;
    const date = new Date(iso);
    if (Number.isNaN(date.getTime())) return null;
    return date.toLocaleTimeString('it-IT', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return null;
  }
}
