import type { CSSProperties } from 'react';

import { getCloudinaryImageUrl } from '../../services/posts';
import type { CouplePost, MonthlyGoal } from '../../types/domain';
import { postMediaItems } from '../../utils/memoryDisplay';

export type MemoryShareFormat = '9:16' | '4:3' | '3:4' | '1:1';
export const MEMORY_SHARE_IMAGE_MIME = 'image/png';
export const MEMORY_SHARE_IMAGE_EXTENSION = 'png';
export type MemoryShareBackground = 'solid' | 'gradient' | 'photo';
export type MemoryShareCardTheme = 'white' | 'black';
export type MemoryShareGradient =
  | 'to-bottom'
  | 'to-top'
  | 'to-right'
  | 'to-left'
  | 'diagonal-down'
  | 'diagonal-up'
  | 'radial';

export interface MemoryShareSettings {
  format: MemoryShareFormat;
  background: MemoryShareBackground;
  solidColor: string;
  gradientColors: [string, string, string];
  gradientDirection: MemoryShareGradient;
  backgroundPhotoId: string;
  backgroundBlur: number;
  cardScale: number;
  mediaHeight: number;
  cardTheme: MemoryShareCardTheme;
  cardAccentColor: string;
  cardAccentTextColor: string;
  showBranding: boolean;
  brandScale: number;
}

type MemoryShareSource = CouplePost | MonthlyGoal;

function memoryShareMedia(source: MemoryShareSource) {
  return 'completion_photos' in source
    ? source.completion_photos.map((photo) => ({ id: photo.id, url: photo.media_url }))
    : postMediaItems(source);
}

export const MEMORY_SHARE_GRADIENTS: Array<{ id: MemoryShareGradient; label: string }> = [
  { id: 'to-bottom', label: '↓ Vertical' },
  { id: 'to-top', label: '↑ Invertido' },
  { id: 'to-right', label: '→ Direita' },
  { id: 'to-left', label: '← Esquerda' },
  { id: 'diagonal-down', label: '↘ Diagonal' },
  { id: 'diagonal-up', label: '↙ Diagonal' },
  { id: 'radial', label: '◉ Radial' }
];

export type MemoryShareAssetCache = Map<string, Promise<string>>;
export type MemoryShareImageLoader = (url: string) => Promise<Blob>;
const MEMORY_SHARE_OUTPUT_SIZE: Record<MemoryShareFormat, { width: number; height: number }> = {
  '9:16': { width: 1080, height: 1920 },
  '4:3': { width: 1440, height: 1080 },
  '3:4': { width: 1080, height: 1440 },
  '1:1': { width: 1080, height: 1080 }
};
export type MemoryShareExportStage =
  | 'load-media'
  | 'proxy-fetch'
  | 'embed-media'
  | 'svg'
  | 'canvas'
  | 'blob'
  | 'file'
  | 'download'
  | 'share';

class MemoryShareStageError extends Error {
  readonly stage: MemoryShareExportStage;
  readonly httpStatus?: number;
  readonly sourceName: string;

  constructor(stage: MemoryShareExportStage, reason: unknown) {
    const source = reason && typeof reason === 'object'
      ? reason as { message?: unknown; name?: unknown; status?: unknown }
      : null;
    super(typeof source?.message === 'string' ? source.message : 'Falha ao preparar a imagem compartilhável.');
    this.name = 'MemoryShareStageError';
    this.stage = stage;
    this.httpStatus = typeof source?.status === 'number' ? source.status : undefined;
    this.sourceName = typeof source?.name === 'string' ? source.name : 'Error';
  }
}

const reportedExportErrors = new WeakSet<object>();

function stagedError(stage: MemoryShareExportStage, reason: unknown) {
  return reason instanceof MemoryShareStageError ? reason : new MemoryShareStageError(stage, reason);
}

export function reportMemoryShareExportFailure(stage: MemoryShareExportStage, reason: unknown) {
  const error = stagedError(stage, reason);
  if (!reportedExportErrors.has(error)) {
    reportedExportErrors.add(error);
    console.error(`[MemoryShareExport] stage=${error.stage}`, {
      httpStatus: error.httpStatus,
      errorName: error.sourceName,
      errorMessage: error.message
    });
  }
  return error;
}

async function runExportStage<T>(stage: MemoryShareExportStage, operation: () => Promise<T> | T) {
  try {
    return await operation();
  } catch (reason) {
    throw reportMemoryShareExportFailure(stage, reason);
  }
}

const FONT_ASSETS = [
  { weight: 400, url: new URL('../../assets/fonts/Poppins-Regular.ttf', import.meta.url).href },
  { weight: 500, url: new URL('../../assets/fonts/Poppins-Medium.ttf', import.meta.url).href },
  { weight: 600, url: new URL('../../assets/fonts/Poppins-SemiBold.ttf', import.meta.url).href },
  { weight: 700, url: new URL('../../assets/fonts/Poppins-Bold.ttf', import.meta.url).href }
];

function gradientValue(settings: MemoryShareSettings) {
  const colors = settings.gradientColors.join(', ');
  const direction: Record<Exclude<MemoryShareGradient, 'radial'>, string> = {
    'to-bottom': 'to bottom',
    'to-top': 'to top',
    'to-right': 'to right',
    'to-left': 'to left',
    'diagonal-down': 'to bottom right',
    'diagonal-up': 'to bottom left'
  };
  return settings.gradientDirection === 'radial'
    ? `radial-gradient(circle at 35% 24%, ${colors})`
    : `linear-gradient(${direction[settings.gradientDirection]}, ${colors})`;
}

export function memoryShareBackgroundStyle(settings: MemoryShareSettings): CSSProperties {
  if (settings.background === 'solid') return { background: settings.solidColor };
  if (settings.background === 'gradient') return { background: gradientValue(settings) };
  return { background: '#21171d' };
}

export function memoryShareBackgroundPhoto(source: MemoryShareSource, photoId: string, variant: 'feed' | 'viewer') {
  const media = memoryShareMedia(source);
  const selected = media.find((item) => item.id === photoId) ?? media[0];
  return selected ? getCloudinaryImageUrl(selected.url, variant) : '';
}

export function memoryShareFilename(source: MemoryShareSource, format: MemoryShareFormat) {
  if ('completion_photos' in source) {
    const date = source.completion_date ?? source.completed_at?.slice(0, 10) ?? source.created_at.slice(0, 10);
    return `conquista-love-jt-${date}-${format.replace(':', 'x')}.png`;
  }
  const date = source.moment_date ?? source.created_at.slice(0, 10);
  return `memoria-love-jt-${date}-${format.replace(':', 'x')}.png`;
}

function pngFilename(filename: string) {
  const basename = filename.trim().replace(/\.[a-z0-9]+$/i, '') || 'memoria-love-jt';
  return `${basename}.${MEMORY_SHARE_IMAGE_EXTENSION}`;
}

export function createMemoryShareImageFile(blob: Blob, filename: string) {
  if (!blob.size) {
    throw reportMemoryShareExportFailure('file', new Error('O arquivo de imagem está vazio.'));
  }
  const imageBlob = blob.type === MEMORY_SHARE_IMAGE_MIME
    ? blob
    : new Blob([blob], { type: MEMORY_SHARE_IMAGE_MIME });
  return new File([imageBlob], pngFilename(filename), {
    type: MEMORY_SHARE_IMAGE_MIME,
    lastModified: Date.now()
  });
}

export function downloadMemoryShareBlob(blob: Blob, filename: string) {
  if (!blob.size || blob.type !== MEMORY_SHARE_IMAGE_MIME) {
    throw reportMemoryShareExportFailure('download', new Error('O arquivo PNG está vazio ou possui um tipo inválido.'));
  }
  const downloadName = pngFilename(filename);
  const imageFile: Blob = typeof File === 'function'
    ? createMemoryShareImageFile(blob, downloadName)
    : blob;
  let objectUrl = '';
  const anchor = document.createElement('a');
  try {
    objectUrl = URL.createObjectURL(imageFile);
    anchor.href = objectUrl;
    anchor.download = downloadName;
    anchor.type = MEMORY_SHARE_IMAGE_MIME;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
  } catch (reason) {
    throw reportMemoryShareExportFailure('download', reason);
  } finally {
    anchor.remove();
    // WebKit may consume the Blob URL after the synthetic click has returned.
    // Keep it alive briefly, then always release it.
    if (objectUrl) window.setTimeout(() => URL.revokeObjectURL(objectUrl), 30_000);
  }
}

function blobToDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Falha ao incorporar recurso.'));
    reader.onerror = () => reject(new Error('Falha ao incorporar recurso.'));
    reader.readAsDataURL(blob);
  });
}

function ensureUsableBlob(blob: Blob, imageOnly: boolean) {
  if (!blob.size) throw new Error('O recurso carregado está vazio.');
  if (imageOnly && !blob.type.startsWith('image/')) throw new Error('Um recurso da memória não é uma imagem válida.');
  return blob;
}

async function fetchAssetBlob(url: string, fallback?: MemoryShareImageLoader, imageOnly = false) {
  let directFailure: unknown = null;
  try {
    const response = await fetch(url, { mode: 'cors', credentials: 'omit', cache: 'force-cache' });
    if (!response.ok) throw new Error('Recurso indisponível.');
    return ensureUsableBlob(await response.blob(), imageOnly);
  } catch (reason) {
    directFailure = reason;
  }
  if (fallback) {
    try {
      return ensureUsableBlob(await fallback(url), imageOnly);
    } catch (reason) {
      throw stagedError('proxy-fetch', reason);
    }
  }
  throw stagedError('load-media', directFailure);
}

function assetDataUrl(url: string, cache: MemoryShareAssetCache, fallback?: MemoryShareImageLoader, imageOnly = false) {
  if (url.startsWith('data:')) return Promise.resolve(url);
  const cacheKey = `${imageOnly ? 'image' : 'asset'}:${url}`;
  const cached = cache.get(cacheKey);
  if (cached) return cached;
  const request = fetchAssetBlob(url, fallback, imageOnly)
    .then(blobToDataUrl)
    .catch((error: unknown) => {
      cache.delete(cacheKey);
      throw error;
    });
  cache.set(cacheKey, request);
  return request;
}

async function waitForImages(root: HTMLElement) {
  const images = [...root.querySelectorAll('img')];
  await Promise.all(images.map(async (image) => {
    if (!image.complete) {
      await new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => resolve(), { once: true });
      });
    }
    if (image.naturalWidth && typeof image.decode === 'function') await image.decode().catch(() => undefined);
  }));
  await new Promise<void>((resolve) => window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve())));
}

function inlineComputedStyles(sourceRoot: HTMLElement, cloneRoot: HTMLElement) {
  const sources: Element[] = [sourceRoot, ...sourceRoot.querySelectorAll('*')];
  const clones: Element[] = [cloneRoot, ...cloneRoot.querySelectorAll('*')];
  sources.forEach((source, index) => {
    const clone = clones[index];
    if (!(clone instanceof HTMLElement || clone instanceof SVGElement)) return;
    const computed = window.getComputedStyle(source);
    for (let propertyIndex = 0; propertyIndex < computed.length; propertyIndex += 1) {
      const property = computed[propertyIndex];
      clone.style.setProperty(property, computed.getPropertyValue(property), computed.getPropertyPriority(property));
    }
    clone.style.setProperty('animation', 'none');
    clone.style.setProperty('transition', 'none');
    clone.style.setProperty('caret-color', 'transparent');
  });
}

async function inlineImages(
  sourceRoot: HTMLElement,
  cloneRoot: HTMLElement,
  cache: MemoryShareAssetCache,
  fallback: MemoryShareImageLoader
) {
  const sourceImages = [...sourceRoot.querySelectorAll('img')];
  const cloneImages = [...cloneRoot.querySelectorAll('img')];
  for (let index = 0; index < sourceImages.length; index += 1) {
    const source = sourceImages[index];
    const clone = cloneImages[index];
    if (!clone) continue;
    const exportSource = source.dataset.exportSrc || source.currentSrc || source.src;
    if (!exportSource) continue;
    try {
      clone.src = await assetDataUrl(exportSource, cache, fallback, true);
    } catch (error) {
      if (source.dataset.exportOptional !== 'true') throw error;
      const replacement = document.createElement('span');
      replacement.textContent = source.dataset.exportFallback || '♡';
      replacement.setAttribute('aria-hidden', 'true');
      clone.replaceWith(replacement);
      continue;
    }
    clone.removeAttribute('srcset');
    clone.removeAttribute('loading');
    clone.removeAttribute('crossorigin');
  }
}

async function embeddedFontCss(cache: MemoryShareAssetCache) {
  const fonts: Array<{ weight: number; dataUrl: string }> = [];
  for (const { weight, url } of FONT_ASSETS) {
    try {
      fonts.push({ weight, dataUrl: await assetDataUrl(url, cache) });
    } catch {
      // The card remains exportable with the browser's local sans-serif fallback.
    }
  }
  return fonts.map(({ weight, dataUrl }) => `@font-face{font-family:'Poppins';src:url('${dataUrl}') format('truetype');font-style:normal;font-weight:${weight};}`).join('');
}

async function loadSvgImage(source: string) {
  const dataUrl = await blobToDataUrl(new Blob([source], { type: 'image/svg+xml;charset=utf-8' }));
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.decoding = 'async';
    image.onload = () => {
      const finish = () => resolve(image);
      if (typeof image.decode === 'function') void image.decode().catch(() => undefined).then(finish);
      else finish();
    };
    image.onerror = () => reject(new Error('Não foi possível finalizar a imagem.'));
    image.src = dataUrl;
  });
}

function dataUrlToBlob(dataUrl: string) {
  const [header, encoded] = dataUrl.split(',', 2);
  if (!header || !encoded || !header.includes('image/png') || !header.includes(';base64')) {
    throw new Error('O navegador não gerou um PNG válido.');
  }
  const bytes = Uint8Array.from(window.atob(encoded), (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: MEMORY_SHARE_IMAGE_MIME });
}

async function canvasPngBlob(canvas: HTMLCanvasElement) {
  let blob: Blob | null = null;
  if (typeof canvas.toBlob === 'function') {
    blob = await new Promise<Blob | null>((resolve, reject) => {
      try {
        canvas.toBlob(resolve, MEMORY_SHARE_IMAGE_MIME);
      } catch (error) {
        reject(error);
      }
    });
  }
  if (!blob) blob = dataUrlToBlob(canvas.toDataURL(MEMORY_SHARE_IMAGE_MIME));
  if (!blob.size) throw new Error('O navegador retornou um PNG vazio.');
  const header = new Uint8Array(await blob.slice(0, 24).arrayBuffer());
  const isPng = header.length === 24
    && header[0] === 0x89
    && header[1] === 0x50
    && header[2] === 0x4e
    && header[3] === 0x47
    && header[4] === 0x0d
    && header[5] === 0x0a
    && header[6] === 0x1a
    && header[7] === 0x0a;
  if (!isPng) throw new Error('O navegador retornou um arquivo PNG inválido.');
  const dimensions = new DataView(header.buffer, header.byteOffset, header.byteLength);
  const encodedWidth = dimensions.getUint32(16);
  const encodedHeight = dimensions.getUint32(20);
  if (encodedWidth !== canvas.width || encodedHeight !== canvas.height) {
    throw new Error('O navegador gerou a imagem com dimensões incorretas.');
  }
  return blob.type === MEMORY_SHARE_IMAGE_MIME
    ? blob
    : new Blob([blob], { type: MEMORY_SHARE_IMAGE_MIME });
}

export async function renderMemoryShareElement(
  element: HTMLElement,
  format: MemoryShareFormat,
  cache: MemoryShareAssetCache,
  fallback: MemoryShareImageLoader
) {
  await runExportStage('load-media', () => Promise.all([document.fonts?.ready ?? Promise.resolve(), waitForImages(element)]));
  const sourceWidth = element.clientWidth;
  const sourceHeight = element.clientHeight;
  if (!sourceWidth || !sourceHeight) {
    throw reportMemoryShareExportFailure('svg', new Error('A área da arte ainda não possui dimensões válidas.'));
  }
  const output = MEMORY_SHARE_OUTPUT_SIZE[format];
  const scaleX = output.width / sourceWidth;
  const scaleY = output.height / sourceHeight;
  const clone = element.cloneNode(true) as HTMLElement;
  inlineComputedStyles(element, clone);
  await runExportStage('embed-media', () => inlineImages(element, clone, cache, fallback));
  await runExportStage('load-media', () => waitForImages(clone));
  const fonts = await embeddedFontCss(cache);
  const svg = await runExportStage('svg', () => {
    const serialized = new XMLSerializer().serializeToString(clone);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${output.width}" height="${output.height}" viewBox="0 0 ${output.width} ${output.height}"><foreignObject x="0" y="0" width="${output.width}" height="${output.height}" overflow="hidden"><div xmlns="http://www.w3.org/1999/xhtml" style="position:relative;width:${output.width}px;height:${output.height}px;overflow:hidden"><style>${fonts}</style><div style="width:${sourceWidth}px;height:${sourceHeight}px;transform:scale(${scaleX},${scaleY});transform-origin:0 0">${serialized}</div></div></foreignObject></svg>`;
  });
  const loadedSvg = await runExportStage('svg', () => loadSvgImage(svg));
  const canvas = document.createElement('canvas');
  canvas.width = output.width;
  canvas.height = output.height;
  try {
    await runExportStage('canvas', () => {
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Este navegador não conseguiu preparar a imagem.');
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.clearRect(0, 0, output.width, output.height);
      context.drawImage(loadedSvg, 0, 0, output.width, output.height);
    });
    return await runExportStage('blob', () => canvasPngBlob(canvas));
  } finally {
    loadedSvg.src = '';
    canvas.width = 1;
    canvas.height = 1;
  }
}
