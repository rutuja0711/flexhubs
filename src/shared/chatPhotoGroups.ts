import type { MessageItem } from './messages';
import { isStickerMessage, isVideoMediaItem, isVoiceMediaAttachment } from './messages';

/** Legacy fallback when no `photoAlbumId` — only batches sent in the same send burst. */
const PHOTO_GROUP_MS = 900;

function normUrl(url?: string | null): string {
  return (url || '').split('?')[0].trim().toLowerCase();
}

function isBareMediaUrlText(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed) return true;
  return (
    trimmed.startsWith('http://') ||
    trimmed.startsWith('https://') ||
    trimmed.startsWith('file://') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('blob:')
  );
}

export function extractImageUrlsFromMessageItem(message: Pick<MessageItem, 'content' | 'media' | 'messageType' | 'galleryImageUrls'>): string[] {
  const urls: string[] = [];

  const push = (raw?: string | null) => {
    const trimmed = raw?.trim();
    if (!trimmed) return;
    const key = normUrl(trimmed);
    if (!key) return;
    if (!urls.some((u) => normUrl(u) === key)) {
      urls.push(trimmed);
    }
  };

  message.galleryImageUrls?.forEach((url) => push(url));

  for (const item of message.media ?? []) {
    if (item.kind === 'gif' || item.kind === 'sticker') {
      continue;
    }
    if (item.kind === 'image' || (item.kind === 'file' && /\.(jpe?g|png|webp|heic|avif|bmp)(\?|$)/i.test(item.name ?? item.url))) {
      push(item.previewUrl ?? item.url);
    }
  }

  if (urls.length === 0) {
    const type = String(message.messageType ?? '').toUpperCase();
    const primary = message.media?.[0];
    if (primary?.url && (type === 'IMAGE' || primary.kind === 'image')) {
      push(primary.url);
    }
  }

  return urls;
}

function isImageSegment(message: MessageItem): boolean {
  const urls = extractImageUrlsFromMessageItem(message);
  if (urls.length === 0) {
    return false;
  }

  if (message.galleryImageUrls && message.galleryImageUrls.length > 1) {
    return true;
  }

  const type = String(message.messageType ?? '').toUpperCase();
  if (type === 'GIF' || type === 'STICKER' || isStickerMessage(message)) {
    return false;
  }

  if (message.media.some((item) => isVideoMediaItem(item) || isVoiceMediaAttachment(item, message.messageType))) {
    return false;
  }

  if (message.poll) {
    return false;
  }

  return message.media.some((item) => item.kind === 'image') || type === 'IMAGE';
}

function isFollowerImageSegment(message: MessageItem): boolean {
  if (!isImageSegment(message)) {
    return false;
  }

  if (message.replyToMessageId) {
    return false;
  }

  const text = message.content.trim();
  if (!text) {
    return true;
  }

  return isBareMediaUrlText(text);
}

function messageTimestampMs(message: MessageItem): number {
  if (!message.createdAt) {
    return 0;
  }
  const t = new Date(message.createdAt).getTime();
  return Number.isNaN(t) ? 0 : t;
}

function senderKey(message: MessageItem): string {
  return String(message.senderId ?? (message.isOwn ? '__self__' : '__peer__'));
}

function captionFromRun(run: MessageItem[]): string {
  for (const msg of run) {
    const text = msg.content.trim();
    if (!text || isBareMediaUrlText(text)) {
      continue;
    }
    return text;
  }
  return '';
}

function urlsFromRun(run: MessageItem[]): string[] {
  const out: string[] = [];
  for (const msg of run) {
    for (const url of extractImageUrlsFromMessageItem(msg)) {
      const key = normUrl(url);
      if (!out.some((u) => normUrl(u) === key)) {
        out.push(url);
      }
    }
  }
  return out;
}

function pickAggregatedStatus(run: MessageItem[]): MessageItem['status'] {
  if (run.some((m) => m.status === 'failed')) {
    return 'failed';
  }
  if (run.some((m) => m.status === 'sending')) {
    return 'sending';
  }
  if (run.every((m) => m.status === 'seen')) {
    return 'seen';
  }
  if (run.some((m) => m.status === 'delivered')) {
    return 'delivered';
  }
  return run[run.length - 1]?.status ?? null;
}

function buildGalleryMedia(urls: string[]): MessageItem['media'] {
  return urls.map((url, index) => ({
    kind: 'image' as const,
    url,
    previewUrl: url,
    name: `Photo ${index + 1}`,
  }));
}

/**
 * Merge back-to-back image uploads into one bubble (same behavior as Flexhubs Mobile).
 */
export function groupAdjacentPhotoMessages(messages: MessageItem[]): MessageItem[] {
  if (messages.length < 2) {
    return messages;
  }

  const out: MessageItem[] = [];
  let i = 0;

  while (i < messages.length) {
    const current = messages[i];

    if (current.galleryImageUrls && current.galleryImageUrls.length > 1) {
      out.push({
        ...current,
        galleryImageUrls: extractImageUrlsFromMessageItem(current),
        media: buildGalleryMedia(extractImageUrlsFromMessageItem(current)),
      });
      i += 1;
      continue;
    }

    if (!isImageSegment(current)) {
      out.push(current);
      i += 1;
      continue;
    }

    const run: MessageItem[] = [current];
    let j = i + 1;
    const anchorMs = messageTimestampMs(current);
    const sk = senderKey(current);

    const anchorAlbumId = current.photoAlbumId?.trim() || null;

    while (j < messages.length) {
      const next = messages[j];
      if (senderKey(next) !== sk) {
        break;
      }
      if (!isFollowerImageSegment(next)) {
        break;
      }

      if (anchorAlbumId) {
        if (next.photoAlbumId !== anchorAlbumId) {
          break;
        }
      } else if (next.photoAlbumId) {
        break;
      } else {
        const nextMs = messageTimestampMs(next);
        if (anchorMs && nextMs && Math.abs(nextMs - anchorMs) > PHOTO_GROUP_MS) {
          break;
        }
      }

      run.push(next);
      j += 1;
    }

    if (run.length >= 2) {
      const urls = urlsFromRun(run);
      const caption = captionFromRun(run);
      const replyId = current.replyToMessageId ?? run.find((r) => r.replyToMessageId)?.replyToMessageId;
      const replyTo = current.replyToMessage ?? run.find((r) => r.replyToMessage)?.replyToMessage;

      out.push({
        ...current,
        content: caption,
        galleryImageUrls: urls,
        media: buildGalleryMedia(urls),
        replyToMessageId: replyId,
        replyToMessage: replyTo,
        status: pickAggregatedStatus(run),
        createdAt: run[run.length - 1]?.createdAt ?? current.createdAt,
      });
      i = j;
    } else {
      out.push(current);
      i += 1;
    }
  }

  return out;
}