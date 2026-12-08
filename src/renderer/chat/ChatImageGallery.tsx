import { useMemo } from 'react';
import { RemoteImage } from '../RemoteImage';
import { openMediaPreviewGallery } from './MediaPreviewHost';
import {
  buildTelegramAlbumLayout,
  TELEGRAM_ALBUM_WIDTH,
} from '../../shared/telegramPhotoAlbumLayout';

type ChatImageGalleryProps = {
  images: string[];
  isSending?: boolean;
  sendProgress?: number | null;
};

export function ChatImageGallery({ images, isSending = false }: ChatImageGalleryProps) {
  const layout = useMemo(() => buildTelegramAlbumLayout(images), [images]);

  return (
    <div
      className="relative overflow-hidden bg-app-surface"
      style={{
        width: layout.width,
        height: layout.height,
        borderRadius: 12,
      }}
    >
      {layout.tiles.map((tile) => (
        <button
          key={tile.key}
          type="button"
          className="absolute overflow-hidden bg-[#F0EBED] transition-opacity hover:opacity-95 dark:bg-app-inset"
          style={{
            left: tile.left,
            top: tile.top,
            width: tile.width,
            height: tile.height,
            borderTopLeftRadius: tile.radiusTopLeft,
            borderTopRightRadius: tile.radiusTopRight,
            borderBottomLeftRadius: tile.radiusBottomLeft,
            borderBottomRightRadius: tile.radiusBottomRight,
          }}
          disabled={isSending}
          aria-label={`View image ${tile.index + 1} of ${images.length}`}
          onClick={() => {
            openMediaPreviewGallery(
              images.map((url, index) => ({
                url,
                kind: 'image' as const,
                name: `Photo ${index + 1}`,
              })),
              tile.index,
            );
          }}
        >
          <RemoteImage src={tile.uri} alt="" className="h-full w-full object-cover" loading="lazy" />
          {tile.showOverflow != null && tile.showOverflow > 0 ? (
            <span className="absolute inset-0 flex items-center justify-center bg-black/55 text-[22px] font-bold tracking-tight text-white">
              +{tile.showOverflow}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}

export const CHAT_IMAGE_GALLERY_WIDTH = TELEGRAM_ALBUM_WIDTH;