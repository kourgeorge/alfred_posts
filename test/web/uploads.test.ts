import { afterEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_SIZE, downloadUpload, encode, fileDetails, hash, uploadFile } from '../../src/web/uploads.js';

const ID = '123e4567-e89b-42d3-a456-426614174000';

afterEach(() => { vi.unstubAllGlobals(); });

describe('fileDetails', () => {
  it('accepts a photo and counts its 2 MiB parts', () => {
    expect(fileDetails({ name: 'cat.JPG', type: 'image/jpeg', size: CHUNK_SIZE + 1 }))
      .toEqual({ name: 'cat.JPG', type: 'image', mime: 'image/jpeg', size: CHUNK_SIZE + 1, parts: 2 });
  });

  it('accepts a video without a browser-given type', () => {
    expect(fileDetails({ name: 'drive.mov', type: '', size: 5 })).toMatchObject({ type: 'video', mime: 'video/quicktime', parts: 1 });
  });

  it('refuses other formats and a file type that does not match the name', () => {
    expect(() => fileDetails({ name: 'doc.pdf', type: 'application/pdf', size: 5 })).toThrow('Choose a JPG, PNG, WebP, MP4, or MOV file.');
    expect(() => fileDetails({ name: 'cat.png', type: 'image/jpeg', size: 5 })).toThrow('Choose a JPG');
  });

  it('refuses empty files and files over the size limits (10 MB image, 50 MB video)', () => {
    expect(() => fileDetails({ name: 'a.png', type: 'image/png', size: 0 })).toThrow('smaller file');
    expect(() => fileDetails({ name: 'a.png', type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toThrow('smaller file');
    expect(fileDetails({ name: 'a.mp4', type: 'video/mp4', size: 50 * 1024 * 1024 }).parts).toBe(25);
    expect(() => fileDetails({ name: 'a.mp4', type: 'video/mp4', size: 50 * 1024 * 1024 + 1 })).toThrow('smaller file');
  });

  it('refuses long names and names with slashes', () => {
    expect(() => fileDetails({ name: `${'a'.repeat(177)}.png`, type: 'image/png', size: 5 })).toThrow('180 characters');
    expect(() => fileDetails({ name: 'a/b.png', type: 'image/png', size: 5 })).toThrow('180 characters');
  });
});

describe('encoding', () => {
  it('hashes with SHA-256 and encodes bytes as base64', async () => {
    expect(await hash(new TextEncoder().encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(encode(new Uint8Array([104, 105]))).toBe('aGk=');
  });
});

describe('uploadFile', () => {
  it('sends each part, then the manifest, and reports progress', async () => {
    const calls: { url: string; method: string; body: Record<string, unknown> }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: String(init.method), body: JSON.parse(String(init.body)) as Record<string, unknown> });
      return new Response('null', { status: 200 });
    }));
    const file = new File([new Uint8Array(CHUNK_SIZE + 10)], 'clip.mp4', { type: 'video/mp4' });
    const progress: number[] = [];
    const manifest = await uploadFile(file, ID, p => progress.push(p));
    expect(calls.map(c => `${c.method} ${c.url}`)).toEqual([
      `PUT /api/uploads/${ID}/parts/0`, `PUT /api/uploads/${ID}/parts/1`, `POST /api/uploads/${ID}`]);
    expect(progress).toEqual([50, 100]);
    expect(manifest).toMatchObject({ id: ID, name: 'clip.mp4', type: 'video', parts: 2, size: CHUNK_SIZE + 10 });
    expect(manifest.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[2]?.body).toMatchObject({ id: ID, sha256: manifest.sha256 });
  });

  it('refuses an id that is not a UUID before sending anything', async () => {
    const send = vi.fn();
    vi.stubGlobal('fetch', send);
    await expect(uploadFile(new File(['x'], 'a.png', { type: 'image/png' }), 'nope', () => {})).rejects.toThrow('Choose the file again.');
    expect(send).not.toHaveBeenCalled();
  });

  it('stops when the upload is cancelled', async () => {
    vi.stubGlobal('fetch', vi.fn());
    const controller = new AbortController();
    controller.abort();
    await expect(uploadFile(new File(['x'], 'a.png', { type: 'image/png' }), ID, () => {}, controller.signal)).rejects.toThrow();
  });
});

describe('downloadUpload', () => {
  const bytes = new TextEncoder().encode('hello');
  const source = async (sha256?: string) => ({
    upload_id: ID, name: 'a.png', mime: 'image/png', size: bytes.length, parts: 1, sha256: sha256 ?? await hash(bytes),
  });
  const serve = () => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ content: encode(bytes) }))));

  it('rebuilds the file from its parts and checks the hash', async () => {
    serve();
    const blob = await downloadUpload(await source());
    expect(blob.type).toBe('image/png');
    expect(await blob.text()).toBe('hello');
  });

  it('refuses a file that does not match the saved hash', async () => {
    serve();
    await expect(downloadUpload(await source('0'.repeat(64)))).rejects.toThrow('does not match');
  });

  it('refuses a part with the wrong length', async () => {
    serve();
    await expect(downloadUpload({ ...await source(), size: 9 })).rejects.toThrow('incomplete');
  });
});
