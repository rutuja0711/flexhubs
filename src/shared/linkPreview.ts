export type LinkPreviewSummary = {
  url: string;
  title: string | null;
  description: string | null;
  imageUrl: string | null;
  siteName: string | null;
};

const URL_REGEX = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;

export function extractUrlsFromText(text: string | null | undefined, limit = 3): string[] {
  if (!text?.trim()) {
    return [];
  }

  const matches = text.match(URL_REGEX) ?? [];
  const normalized: string[] = [];

  for (const raw of matches) {
    let url = raw.replace(/[),.;!?]+$/g, '');
    if (url.startsWith('www.')) {
      url = `https://${url}`;
    }

    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        continue;
      }
      if (!normalized.includes(parsed.href)) {
        normalized.push(parsed.href);
      }
    } catch {
      // skip invalid URLs
    }

    if (normalized.length >= limit) {
      break;
    }
  }

  return normalized;
}

export function isMapPreviewUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '').toLowerCase();
    if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
      return parsed.pathname.toLowerCase().includes('/maps');
    }
    if (host === 'google.com' || host.endsWith('.google.com')) {
      return parsed.pathname.toLowerCase().startsWith('/maps');
    }
    if (host === 'maps.apple.com' || host === 'apple.maps') {
      return true;
    }
    return host.includes('openstreetmap') || host.includes('mapbox.com');
  } catch {
    return false;
  }
}

export function mapPreviewFallbackLabel(url: string): { title: string; description: string | null } {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./i, '');
    const title = host.includes('apple') ? 'Apple Maps' : host.includes('google') ? 'Google Maps' : 'Map location';
    const q = parsed.searchParams.get('q') ?? parsed.searchParams.get('query');
    const description = q?.trim() ? decodeURIComponent(q.replace(/\+/g, ' ')) : 'Shared map link';
    return { title, description };
  } catch {
    return { title: 'Map location', description: 'Shared map link' };
  }
}