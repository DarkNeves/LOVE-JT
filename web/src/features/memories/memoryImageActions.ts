const extensionByMime: Record<string, string> = {
  'image/avif': 'avif',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
};

function downloadExtension(url: string, mime: string) {
  const fromMime = extensionByMime[mime.toLowerCase()];
  if (fromMime) return fromMime;
  try {
    const match = new URL(url).pathname.match(/\.([a-z0-9]{2,5})$/i);
    if (match) return match[1].toLowerCase();
  } catch {
    // The fetch below will surface an invalid URL to the user.
  }
  return 'jpg';
}

export async function downloadImage(imageUrl: string, dateValue: string, kind: 'memoria' | 'conquista' = 'memoria') {
  const image = await prepareImageDownload(imageUrl, dateValue, kind);
  triggerImageDownload(image);
}

export interface PreparedImageDownload {
  blob: Blob;
  filename: string;
  mime: string;
}

function downloadDate(value: string) {
  const created = new Date(value);
  return Number.isNaN(created.getTime()) ? 'foto' : created.toISOString().slice(0, 10);
}

export async function prepareImageDownload(
  imageUrl: string,
  dateValue: string,
  kind: 'memoria' | 'conquista',
  position?: number,
  signal?: AbortSignal
): Promise<PreparedImageDownload> {
  const response = await fetch(imageUrl, signal ? { signal } : undefined);
  if (!response.ok) throw new Error('download-failed');
  const blob = await response.blob();
  if (!blob.size) throw new Error('empty-download');
  const extension = downloadExtension(imageUrl, blob.type);
  const mime = Object.entries(extensionByMime).find(([, value]) => value === extension)?.[0]
    ?? (blob.type.startsWith('image/') ? blob.type : 'image/jpeg');
  const suffix = position === undefined ? '' : `-${String(position + 1).padStart(2, '0')}`;
  return {
    blob: blob.type === mime ? blob : new Blob([blob], { type: mime }),
    filename: `${kind}-love-jt-${downloadDate(dateValue)}${suffix}.${extension}`,
    mime
  };
}

export function triggerImageDownload({ blob, filename, mime }: PreparedImageDownload) {
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  anchor.type = mime;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
}
