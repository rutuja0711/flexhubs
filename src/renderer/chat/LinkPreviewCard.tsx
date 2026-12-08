import { useState } from 'react';
import { FiExternalLink, FiMapPin } from 'react-icons/fi';
import type { LinkPreviewSummary } from '../../shared/linkPreview';
import { isMapPreviewUrl } from '../../shared/linkPreview';
import { RemoteImage } from '../RemoteImage';

function readHostname(url: string, siteName: string | null): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, '').toLowerCase();
  } catch {
    return (siteName ?? 'link').toLowerCase();
  }
}

function resolvePreviewImage(preview: LinkPreviewSummary): string | null {
  const rawImage = preview.imageUrl?.trim();
  if (rawImage) {
    try {
      return new URL(rawImage, preview.url).href;
    } catch {
      return rawImage;
    }
  }

  const hostname = readHostname(preview.url, preview.siteName);
  if (isMapPreviewUrl(preview.url)) {
    return null;
  }

  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(hostname)}&sz=128`;
}

export function LinkPreviewCard({ preview, compact = false }: { preview: LinkPreviewSummary; compact?: boolean }) {
  const [imageFailed, setImageFailed] = useState(false);
  const hostname = readHostname(preview.url, preview.siteName);
  const isMap = isMapPreviewUrl(preview.url);
  const imageUrl = resolvePreviewImage(preview);
  const hasImage = Boolean(imageUrl) && !imageFailed;

  const openLink = () => {
    if (window.electronAPI?.openExternalUrl) {
      void window.electronAPI.openExternalUrl(preview.url);
      return;
    }

    window.open(preview.url, '_blank', 'noopener,noreferrer');
  };

  return (
    <button
      type="button"
      onClick={openLink}
      className={`group block w-full max-w-sm overflow-hidden rounded-xl border border-app-border/70 bg-app-card/80 text-left transition-colors hover:border-accent/40 hover:bg-app-chat-hover ${
        compact ? 'mt-1.5' : 'mt-2'
      }`}
    >
      <div className={`flex ${hasImage ? 'flex-row' : 'flex-col'} gap-0`}>
        {hasImage ? (
          <div className="h-24 w-28 shrink-0 overflow-hidden bg-app-inset">
            <RemoteImage
              src={imageUrl!}
              alt={preview.title ?? hostname}
              className="h-full w-full object-cover"
              loading="lazy"
              onError={() => setImageFailed(true)}
            />
          </div>
        ) : isMap ? (
          <div className="flex h-14 w-full items-center gap-2 border-b border-app-border/50 bg-app-inset/70 px-3 py-2 text-accent-soft">
            <FiMapPin className="shrink-0 text-base" />
            <span className="text-xs font-semibold uppercase tracking-wide">Map</span>
          </div>
        ) : null}
        <div className="min-w-0 flex-1 px-3 py-2.5">
          <p className="line-clamp-2 text-sm font-semibold text-app-text">
            {preview.title?.trim() || hostname}
          </p>
          {preview.description ? (
            <p className="mt-0.5 line-clamp-2 text-xs text-app-muted">{preview.description}</p>
          ) : null}
          <p className="mt-1 flex items-center gap-1 text-[11px] text-app-muted">
            <span className="truncate">{preview.siteName?.trim() || hostname}</span>
            <FiExternalLink className="shrink-0 opacity-0 transition-opacity group-hover:opacity-100" />
          </p>
        </div>
      </div>
    </button>
  );
}

export function MessageLinkPreviews({
  previews,
  compact = false,
}: {
  previews?: LinkPreviewSummary[];
  compact?: boolean;
}) {
  if (!previews?.length) {
    return null;
  }

  return (
    <div className={`space-y-2 ${compact ? 'max-w-sm' : ''}`}>
      {previews.map((preview) => (
        <LinkPreviewCard key={preview.url} preview={preview} compact={compact} />
      ))}
    </div>
  );
}