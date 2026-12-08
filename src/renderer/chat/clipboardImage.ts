const IMAGE_EXT_PATTERN = /\.(png|jpe?g|gif|webp|bmp|heic|heif)$/i;

export function normalizePastedImageFile(file: File): File {
  const mimeType =
    file.type && file.type.startsWith('image/')
      ? file.type
      : guessImageMimeFromName(file.name) ?? 'image/png';
  const extension =
    mimeType === 'image/jpeg'
      ? 'jpg'
      : mimeType === 'image/webp'
        ? 'webp'
        : mimeType === 'image/gif'
          ? 'gif'
          : 'png';
  const hasUsableName =
    Boolean(file.name) &&
    file.name !== 'image.png' &&
    !file.name.startsWith('blob') &&
    !file.name.startsWith('image.');

  if (hasUsableName && file.type === mimeType) {
    return file;
  }

  return new File([file], `pasted-image-${Date.now()}.${extension}`, {
    type: mimeType,
    lastModified: file.lastModified || Date.now(),
  });
}

function guessImageMimeFromName(name: string): string | null {
  const lower = name.toLowerCase();
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.bmp')) return 'image/bmp';
  if (lower.endsWith('.heic') || lower.endsWith('.heif')) return 'image/heic';
  if (lower.endsWith('.png')) return 'image/png';
  return null;
}

function isClipboardImageFile(file: File): boolean {
  if (file.type.startsWith('image/')) {
    return true;
  }
  if (IMAGE_EXT_PATTERN.test(file.name)) {
    return true;
  }
  // Screenshots / Copy image in Electron often use empty type with a non-zero blob.
  if (!file.type && file.size > 0) {
    return true;
  }
  return false;
}

function pushUniqueFile(files: File[], seen: Set<string>, file: File | null): void {
  if (!file || !isClipboardImageFile(file)) {
    return;
  }
  const key = `${file.name}:${file.size}:${file.lastModified}`;
  if (seen.has(key)) {
    return;
  }
  seen.add(key);
  files.push(normalizePastedImageFile(file));
}

export function extractClipboardImageFiles(clipboard: DataTransfer): File[] {
  const files: File[] = [];
  const seen = new Set<string>();

  for (const item of Array.from(clipboard.items)) {
    if (item.kind === 'file' || item.type.startsWith('image/')) {
      pushUniqueFile(files, seen, item.getAsFile());
    }
  }

  for (const file of Array.from(clipboard.files)) {
    pushUniqueFile(files, seen, file);
  }

  return files;
}

function dataUrlToFile(dataUrl: string): File | null {
  const match = dataUrl.match(/^data:([^;,]+);base64,(.+)$/);
  if (!match) {
    return null;
  }
  try {
    const mimeType = match[1];
    const binary = atob(match[2]);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) {
      bytes[index] = binary.charCodeAt(index);
    }
    const blob = new Blob([bytes], { type: mimeType });
    return normalizePastedImageFile(
      new File([blob], `pasted-image-${Date.now()}.png`, { type: mimeType }),
    );
  } catch {
    return null;
  }
}

/** HTML copy (e.g. Ctrl+C on an <img>) often exposes only text/html, not file items. */
export function extractImageFileFromClipboardHtml(clipboard: DataTransfer): File | null {
  const html = clipboard.getData('text/html');
  if (!html.trim()) {
    return null;
  }
  const srcMatch = html.match(/\bsrc\s*=\s*["'](data:image\/[^"']+)["']/i);
  if (srcMatch?.[1]) {
    return dataUrlToFile(srcMatch[1]);
  }
  return null;
}

export function extractImageUrlFromClipboardHtml(clipboard: DataTransfer): string | null {
  const html = clipboard.getData('text/html');
  if (!html.trim()) {
    return null;
  }
  if (/data:image\//i.test(html)) {
    return null;
  }
  const imgMatch = html.match(/<img\b[^>]*\bsrc\s*=\s*["'](https?:\/\/[^"']+)["']/i);
  return imgMatch?.[1]?.trim() ?? null;
}

export async function blobToClipboardPng(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') {
    return blob;
  }
  if (typeof createImageBitmap !== 'function') {
    return blob.type.startsWith('image/') ? blob : new Blob([blob], { type: 'image/png' });
  }

  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  const context = canvas.getContext('2d');
  if (!context) {
    bitmap.close();
    return new Blob([blob], { type: 'image/png' });
  }
  context.drawImage(bitmap, 0, 0);
  bitmap.close();

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (encoded) => {
        if (encoded) {
          resolve(encoded);
          return;
        }
        reject(new Error('Failed to encode clipboard image'));
      },
      'image/png',
    );
  });
}

export async function writeImageBlobToClipboard(blob: Blob): Promise<void> {
  const png = await blobToClipboardPng(blob);
  const item = new ClipboardItem({
    'image/png': Promise.resolve(png),
  });
  await navigator.clipboard.write([item]);
}