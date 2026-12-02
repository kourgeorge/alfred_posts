// Image checks and previews with sharp (replaces Pillow in studio/media.py, studio/uploads.py, studio/news.py).
import sharp from 'sharp';
import { UserError } from './openai.js';

const MIME: Record<string, string> = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
export const MAX_PIXELS = 40_000_000;

export interface ImageInfo { width: number; height: number; format: string; frames: number }

/** Size, MIME type and frame count when the bytes decode as an image, otherwise null. */
export async function imageInfo(data: Uint8Array): Promise<ImageInfo | null> {
  try {
    const meta = await sharp(data, { limitInputPixels: MAX_PIXELS }).metadata();
    const format = meta.format ? MIME[meta.format] : undefined;
    if (!format || !meta.width || !meta.height) return null;
    return { width: meta.width, height: meta.height, format, frames: meta.pages ?? 1 };
  } catch { return null; }
}

/** A JPEG data URL that fits within 720x480 (orientation applied, white background), or null. */
export async function thumbnail(data: Uint8Array, quality = 65): Promise<string | null> {
  try {
    const jpeg = await sharp(data, { limitInputPixels: MAX_PIXELS }).rotate()
      .resize(720, 480, { fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' }).jpeg({ quality }).toBuffer();
    return jpeg.length ? `data:image/jpeg;base64,${jpeg.toString('base64')}` : null;
  } catch { return null; }
}

/** The small preview of a news image; null when it is too small, too large, or not an image. */
export async function newsPreview(data: Uint8Array): Promise<string | null> {
  const info = await imageInfo(data);
  if (!info || info.width < 300 || info.height < 150 || info.width * info.height > MAX_PIXELS) return null;
  return thumbnail(data, 70);
}

export interface UploadItem { type: string; mime: string }

const MP4_BRANDS = ['isom', 'iso2', 'iso4', 'iso5', 'iso6', 'mp41', 'mp42', 'avc1', 'M4V ', 'MSNV'];
const ascii = (data: Uint8Array, start: number, end: number) => String.fromCharCode(...data.subarray(start, end));

/** Checks an upload really is what its manifest says. Throws a UserError when it is not. */
export async function validateMedia(item: UploadItem, data: Uint8Array): Promise<void> {
  if (item.type === 'image') {
    const bad = new UserError('This image could not be opened. Choose a valid JPG, PNG, or WebP file.');
    const info = await imageInfo(data);
    if (!info) throw bad;
    if (info.format !== item.mime || info.frames !== 1) throw new UserError('Choose a still JPG, PNG, or WebP image.');
    try { await sharp(data, { limitInputPixels: MAX_PIXELS }).raw().toBuffer(); } catch { throw bad; }
    return;
  }
  // Check the container signature only. No frames or audio go to the AI.
  const brands = item.mime === 'video/quicktime' ? ['qt  '] : MP4_BRANDS;
  if (data.length < 32 || ascii(data, 4, 8) !== 'ftyp' || !brands.includes(ascii(data, 8, 12)))
    throw new UserError('Choose a valid MP4 or MOV video.');
}
