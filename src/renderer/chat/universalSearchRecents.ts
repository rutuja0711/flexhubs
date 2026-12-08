const STORAGE_KEY = 'flexhub_recent_searches_v1';

export function readUniversalSearchRecents(): string[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  } catch {
    return [];
  }
}

export function writeUniversalSearchRecents(items: string[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 8)));
  } catch {
    // Ignore storage errors.
  }
}

export function pushUniversalSearchRecent(term: string, existing: string[]): string[] {
  const clean = term.trim();
  if (!clean) {
    return existing;
  }

  const updated = [clean, ...existing.filter((item) => item.toLowerCase() !== clean.toLowerCase())].slice(
    0,
    8,
  );
  writeUniversalSearchRecents(updated);
  return updated;
}