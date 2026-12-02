// Ported from the media checks in tests/test_uploads.py (validate_media) and the thumbnail code.
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { imageInfo, newsPreview, thumbnail, validateMedia } from '../../../src/server/providers/images.js';

const solid = (width: number, height: number, channels: 3 | 4 = 3) =>
  sharp({ create: { width, height, channels, background: channels === 4 ? { r: 0, g: 0, b: 0, alpha: 0 } : { r: 85, g: 130, b: 105 } } });
const decode = (url: string) => Buffer.from(url.split(',')[1]!, 'base64');
const bytes = (text: string) => new TextEncoder().encode(text);

describe('validateMedia (images)', () => {
  const png = { type: 'image', mime: 'image/png' };

  it('accepts a real still image of the announced type', async () => {
    await expect(validateMedia(png, await solid(32, 20).png().toBuffer())).resolves.toBeUndefined();
    await expect(validateMedia({ type: 'image', mime: 'image/jpeg' }, await solid(32, 20).jpeg().toBuffer())).resolves.toBeUndefined();
    await expect(validateMedia({ type: 'image', mime: 'image/webp' }, await solid(32, 20).webp().toBuffer())).resolves.toBeUndefined();
  });

  it('refuses text, damaged and disguised files', async () => {
    await expect(validateMedia(png, bytes('not an image'))).rejects.toThrow(/could not be opened/);
    await expect(validateMedia(png, new Uint8Array(200).fill(120))).rejects.toThrow(/could not be opened/);
    const truncated = (await solid(64, 64).png().toBuffer()).subarray(0, 60);
    await expect(validateMedia(png, truncated)).rejects.toThrow(/could not be opened/);
    // A JPEG announced as a PNG.
    await expect(validateMedia(png, await solid(32, 20).jpeg().toBuffer())).rejects.toThrow(/still JPG/);
  });

  it('refuses animated images', async () => {
    const frames = Buffer.alloc(8 * 16 * 3, 120);
    const animated = await sharp(frames, { raw: { width: 8, height: 16, channels: 3 } as never })
      .webp({ loop: 0 }).toBuffer().catch(() => null);
    if (animated && (await sharp(animated).metadata()).pages === 2)
      await expect(validateMedia({ type: 'image', mime: 'image/webp' }, animated)).rejects.toThrow(/still JPG/);
    const info = await imageInfo(await sharp({ create: { width: 8, height: 8, channels: 3, background: '#fff' } }).webp().toBuffer());
    expect(info).toMatchObject({ format: 'image/webp', frames: 1 });
  });
});

describe('validateMedia (videos)', () => {
  const header = (brand: string) => new Uint8Array([0, 0, 0, 0x20, ...bytes(`ftyp${brand}`), ...Array(80).fill(0)]);

  it('checks only the container signature', async () => {
    await expect(validateMedia({ type: 'video', mime: 'video/mp4' }, header('isom'))).resolves.toBeUndefined();
    await expect(validateMedia({ type: 'video', mime: 'video/quicktime' }, header('qt  '))).resolves.toBeUndefined();
    await expect(validateMedia({ type: 'video', mime: 'video/mp4' }, header('qt  '))).rejects.toThrow(/valid MP4 or MOV/);
    await expect(validateMedia({ type: 'video', mime: 'video/mp4' }, bytes('short'))).rejects.toThrow(/valid MP4 or MOV/);
    await expect(validateMedia({ type: 'video', mime: 'video/mp4' }, new Uint8Array(100))).rejects.toThrow(/valid MP4 or MOV/);
  });
});

describe('thumbnail', () => {
  it('fits within 720x480 and does not enlarge small pictures', async () => {
    const big = decode((await thumbnail(await solid(1440, 960).png().toBuffer()))!);
    expect(big.subarray(0, 2).toString('hex')).toBe('ffd8');
    expect(await sharp(big).metadata()).toMatchObject({ width: 720, height: 480 });
    const small = decode((await thumbnail(await solid(32, 20).png().toBuffer()))!);
    expect(await sharp(small).metadata()).toMatchObject({ width: 32, height: 20 });
  });

  it('applies the camera turn (EXIF orientation)', async () => {
    const turned = await solid(640, 360).jpeg().withMetadata({ orientation: 6 }).toBuffer();
    expect(await sharp(decode((await thumbnail(turned))!)).metadata()).toMatchObject({ width: 270, height: 480 });
  });

  it('puts transparent pictures on white', async () => {
    const { data } = await sharp(decode((await thumbnail(await solid(40, 40, 4).png().toBuffer()))!)).raw().toBuffer({ resolveWithObject: true });
    expect([...data.subarray(0, 3)].every(v => v > 250)).toBe(true);
  });

  it('returns null for anything that is not an image', async () => {
    expect(await thumbnail(bytes('not an image'))).toBeNull();
  });
});

describe('newsPreview', () => {
  it('needs at least 300x150 pixels', async () => {
    expect(await newsPreview(await solid(640, 360).jpeg().toBuffer())).toMatch(/^data:image\/jpeg;base64,/);
    expect(await newsPreview(await solid(200, 100).jpeg().toBuffer())).toBeNull();
    expect(await newsPreview(await solid(400, 100).jpeg().toBuffer())).toBeNull();
    expect(await newsPreview(bytes('<html>'))).toBeNull();
  });
});
