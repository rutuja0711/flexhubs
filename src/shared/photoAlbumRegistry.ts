const STORAGE_KEY = 'flexhubs:desktop:photo-album-registry:v1';
const MAX_ENTRIES = 4000;

type Registry = Record<string, string>;

function readRegistry(): Registry {
  if (typeof localStorage === 'undefined') {
    return {};
  }

  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {};
    }

    const parsed = JSON.parse(raw) as Registry;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeRegistry(registry: Registry): void {
  if (typeof localStorage === 'undefined') {
    return;
  }

  try {
    const keys = Object.keys(registry);
    if (keys.length > MAX_ENTRIES) {
      const trimmed: Registry = {};
      for (const key of keys.slice(-MAX_ENTRIES)) {
        trimmed[key] = registry[key];
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    }

    localStorage.setItem(STORAGE_KEY, JSON.stringify(registry));
  } catch {
    // ignore quota errors
  }
}

export function createPhotoAlbumId(): string {
  return `album-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function registerMessagePhotoAlbum(messageId: string, albumId: string): void {
  if (!messageId || !albumId) {
    return;
  }

  const registry = readRegistry();
  registry[messageId] = albumId;
  writeRegistry(registry);
}

export function registerMessagesPhotoAlbum(messageIds: string[], albumId: string): void {
  for (const messageId of messageIds) {
    registerMessagePhotoAlbum(messageId, albumId);
  }
}

export function lookupMessagePhotoAlbum(messageId: string): string | null {
  if (!messageId) {
    return null;
  }

  return readRegistry()[messageId] ?? null;
}

export function applyPhotoAlbumRegistryToMessages<T extends { id: string; photoAlbumId?: string }>(
  messages: T[],
): T[] {
  if (messages.length === 0) {
    return messages;
  }

  const registry = readRegistry();
  let changed = false;

  const next = messages.map((message) => {
    if (message.photoAlbumId) {
      return message;
    }

    const albumId = registry[message.id];
    if (!albumId) {
      return message;
    }

    changed = true;
    return { ...message, photoAlbumId: albumId };
  });

  return changed ? next : messages;
}