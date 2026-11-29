export interface WatchHistoryItem {
  id: number | string;
  type: 'movie' | 'show';
  title: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  release_date?: string;
  first_air_date?: string;
  season?: number;
  episode?: number;
  currentTime: number;
  duration: number;
  timestamp: number;
}

const STORAGE_KEY = 'awdres_watch_history';

export function getWatchHistory(): WatchHistoryItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWatchProgress(item: Omit<WatchHistoryItem, 'timestamp'>): void {
  try {
    const history = getWatchHistory();
    const existingIdx = history.findIndex(
      (h) => String(h.id) === String(item.id) && h.type === item.type
    );

    const newItem: WatchHistoryItem = {
      ...item,
      timestamp: Date.now(),
    };

    if (existingIdx >= 0) {
      history[existingIdx] = newItem;
    } else {
      history.unshift(newItem);
    }

    // Keep max 20 recent items
    const trimmed = history.slice(0, 20);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
  } catch {
    // Ignore storage quota errors
  }
}

export function removeWatchProgress(id: number | string, type: 'movie' | 'show'): void {
  try {
    const history = getWatchHistory();
    const filtered = history.filter((h) => !(String(h.id) === String(id) && h.type === type));
    localStorage.setItem(STORAGE_KEY, JSON.stringify(filtered));
  } catch {
    // Ignore errors
  }
}
