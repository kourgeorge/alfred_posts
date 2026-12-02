import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  FileStore, MEDIA_CHUNK, PREVIEW_PREFIX, StoreError, mediaUrl, splitPreviews,
} from '../../src/server/store.js';

const fixtures = path.join(import.meta.dirname, '..', 'fixtures');
let tmp: string;
let store: FileStore;

beforeEach(async () => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-store-'));
  store = new FileStore(path.join(tmp, 'state'), { env: {} });
  await store.initialize();
});
afterEach(() => fs.rmSync(tmp, { recursive: true, force: true }));

const rejects = async (promise: Promise<unknown>, status?: number) => {
  const error: any = await promise.then(() => null, e => e);
  expect(error).toBeInstanceOf(StoreError);
  if (status) expect(error.status).toBe(status);
};

describe('state file', () => {
  it('initializes once and reads', async () => {
    const { state, sha } = await store.read();
    expect(state.drafts).toEqual([]);
    expect(sha).toBeTruthy();
    await store.initialize();
    expect((await store.read()).state.version).toBe(1);
  });

  it('takes the first posted history from the environment', async () => {
    const other = new FileStore(path.join(tmp, 'other'), { env: { INITIAL_POSTED_HISTORY: '{"image": ["a"]}' } });
    await other.initialize();
    expect((await other.read()).state.posted).toEqual({ image: ['a'] });
  });

  it('keeps a change and returns its result', async () => {
    expect(await store.change(s => { s.drafts.push({ id: 'd1' }); return 'ok'; })).toBe('ok');
    const again = new FileStore(store.root);
    expect((await again.read()).state.drafts).toEqual([{ id: 'd1' }]);
  });

  it('writes nothing when the change fails', async () => {
    await expect(store.change(s => { s.drafts.push({ id: 'x' }); throw new Error('boom'); })).rejects.toThrow('boom');
    expect((await store.read()).state.drafts).toEqual([]);
    await store.change(s => { s.operations.push('after'); });  // the lock is free again
    expect((await store.read()).state.operations).toEqual(['after']);
  });

  it('loses no update when many changes run at once', async () => {
    await Promise.all(Array.from({ length: 80 }, () => store.change(s => { s.operations.push('t'); })));
    expect((await store.read()).state.operations).toHaveLength(80);
  });

  it('leaves no temporary files and uses private permissions', async () => {
    await store.change(s => { s.operations.push('a'); });
    expect(fs.readdirSync(store.root).filter(n => n.startsWith('.tmp-'))).toEqual([]);
    expect(fs.statSync(path.join(store.root, 'state.json')).mode & 0o777).toBe(0o600);
  });

  it('splits inline previews out of state.json', async () => {
    const image = Buffer.from('jpeg').toString('base64');
    await store.change(s => { s.drafts.push({ id: 'd1', preview: PREVIEW_PREFIX + image }); });
    const draft = (await store.read()).state.drafts[0];
    expect(draft.preview).toBeNull();
    expect(draft.has_preview).toBe(true);
    expect((await store.readFile('previews/d1.jpg', 100)).toString()).toBe('jpeg');
    expect((await store.readPreview('d1'))?.toString()).toBe('jpeg');
  });

  it('drops unusable previews and clears the flag of deleted drafts', () => {
    const state = { drafts: [
      { id: '../bad', preview: PREVIEW_PREFIX + 'AAAA' },
      { id: 'ok', preview: PREVIEW_PREFIX + '!!!' },
      { id: 'gone', status: 'deleted', has_preview: true, preview: null },
    ] };
    expect(splitPreviews(state)).toEqual({});
    expect(state.drafts.map(d => d.preview)).toEqual([null, null, null]);
    expect(state.drafts[2]!.has_preview).toBe(false);
  });
});

describe('files', () => {
  it('lists, reads and deletes, pruning empty folders', async () => {
    await store.save({ 'uploads/a/part-00.bin': Buffer.from('abc'), 'uploads/a/part-01.bin': Buffer.from('d') });
    expect((await store.readFile('uploads/a/part-00.bin', 10)).toString()).toBe('abc');
    expect(await store.list('uploads/a')).toEqual(['part-00.bin', 'part-01.bin']);
    await rejects(store.readFile('uploads/a/part-00.bin', 2));
    await rejects(store.readFile('uploads/missing', 10));
    expect(await store.list('uploads/missing')).toBeNull();
    await store.save({}, ['uploads/a/part-00.bin', 'uploads/a/part-01.bin']);
    expect(await store.list('uploads/a')).toBeNull();
    expect(await store.list('uploads')).toBeNull();
  });

  it('refuses paths outside the folder', async () => {
    for (const bad of ['../x', '/etc/passwd', 'a//b', '']) await rejects(store.readFile(bad, 10));
  });

  it('writes an upload part once; the same bytes are fine, different bytes are a 409', async () => {
    expect(await store.writeUpload('uploads/u1/part-00.bin', Buffer.from('one'))).toEqual({ size: 3 });
    await store.writeUpload('uploads/u1/part-00.bin', Buffer.from('one'));
    await rejects(store.writeUpload('uploads/u1/part-00.bin', Buffer.from('two')), 409);
    await rejects(store.writeUpload('state.json', Buffer.from('x')), 404);
    expect(fs.readdirSync(path.join(store.root, 'uploads/u1'))).toEqual(['part-00.bin']);
  });

  it('swaps a small file only when its hash still matches', async () => {
    expect(await store.readText('telegram/chat-1.json')).toBeNull();
    expect(await store.writeText('telegram/chat-1.json', '{"a":1}', undefined)).toBe(true);
    expect(await store.writeText('telegram/chat-1.json', '{"a":2}', undefined)).toBe(false);
    const first = (await store.readText('telegram/chat-1.json'))!;
    expect(first.text).toBe('{"a":1}');
    expect(first.sha).toBe(createHash('sha1').update('{"a":1}').digest('hex'));
    expect(await store.writeText('telegram/chat-1.json', '{"a":2}', 'stale')).toBe(false);
    expect(await store.writeText('telegram/chat-1.json', '{"a":2}', first.sha)).toBe(true);
    expect((await store.readText('telegram/chat-1.json'))!.text).toBe('{"a":2}');
  });
});

describe('media links', () => {
  const manifestOf = async (s: FileStore, token: string) =>
    JSON.parse((await s.readFile(`media/${token}/manifest.json`, 8192)).toString());

  it('stages, removes and cleans up', async () => {
    const data = Buffer.alloc(MEDIA_CHUNK + 5, 7);
    const token = await store.stageMedia(data, 'video/mp4');
    expect(token).toMatch(/^[0-9a-f]{32}$/);
    const manifest = await manifestOf(store, token);
    expect(manifest).toMatchObject({ type: 'video/mp4', size: data.length, parts: 2,
      sha256: createHash('sha256').update(data).digest('hex') });
    expect((await store.readFile(`media/${token}/part-01.bin`, 100)).length).toBe(5);
    expect(await store.cleanupMedia()).toBe(0);
    expect(await store.removeMedia(token)).toBe(true);
    expect(await store.removeMedia(token)).toBe(false);
    for (const bad of ['../state', 'A'.repeat(32), `${token}/x`]) await rejects(store.removeMedia(bad));
  });

  it('cleans up expired and broken folders, and staging clears them too', async () => {
    let clock = 1000;
    const s = new FileStore(path.join(tmp, 'clock'), { now: () => clock, env: {} });
    await s.initialize();
    const old = await s.stageMedia(Buffer.from('old'), 'image/jpeg', 60);
    const kept = await s.stageMedia(Buffer.from('kept'), 'image/jpeg', 3600);
    await s.save({ [`media/${'f'.repeat(32)}/part-00.bin`]: Buffer.from('broken, no manifest') });
    clock = 1100;
    expect(await s.cleanupMedia()).toBe(2);
    expect(await s.cleanupMedia()).toBe(0);
    expect(await s.list('media')).toEqual([kept]);
    expect(old).not.toBe(kept);
    clock = 5000;
    const fresh = await s.stageMedia(Buffer.from('fresh'), 'image/jpeg');
    expect(await s.list('media')).toEqual([fresh]);
  });

  it('refuses bad input', async () => {
    const big = Buffer.alloc(50 * 1024 * 1024 + 1);
    await rejects(store.stageMedia(Buffer.from('x'), 'image/png'));
    await rejects(store.stageMedia(Buffer.alloc(0), 'image/jpeg'));
    await rejects(store.stageMedia(big, 'image/jpeg'));
    await rejects(store.stageMedia(Buffer.from('x'), 'image/jpeg', 10));
    await rejects(store.stageMedia(Buffer.from('x'), 'image/jpeg', 100000));
    expect(await store.list('media')).toBeNull();
  });

  it('builds the public address from an https gateway address', () => {
    const token = '0123456789abcdef'.repeat(2);
    expect(mediaUrl('https://gateway.example/', token, 'image/jpeg')).toBe(`https://gateway.example/media/${token}.jpg`);
    expect(mediaUrl('https://gateway.example', token, 'video/mp4')).toBe(`https://gateway.example/media/${token}.mp4`);
    expect(() => mediaUrl('http://gateway.example', token, 'image/jpeg')).toThrow(StoreError);
    expect(() => mediaUrl('', token, 'image/jpeg')).toThrow(StoreError);
    expect(() => mediaUrl('https://g', '../x', 'image/jpeg')).toThrow(StoreError);
    expect(() => mediaUrl('https://g', token, 'image/png')).toThrow(StoreError);
  });
});

describe('files made by the Python studio', () => {
  it('a state.json from Python reads back unchanged and survives a change', async () => {
    const dir = path.join(tmp, 'sample');
    fs.cpSync(path.join(fixtures, 'sample-state'), dir, { recursive: true });
    const sampleStore = new FileStore(dir, { env: {} });
    const raw = fs.readFileSync(path.join(dir, 'state.json'));
    const { state, sha } = await sampleStore.read();
    expect(state).toEqual(JSON.parse(raw.toString('utf8')));
    expect(sha).toBe(createHash('sha1').update(raw).digest('hex'));
    expect(state.drafts[0].text).toBe('שלום עולם \u{1F600} \u201cquoted\u201d');
    expect(state.scheduler.last_started_at).toBe('2026-10-06T10:22:01.123456+00:00');
    expect((await sampleStore.readFile('previews/d1.jpg', 100)).toString('latin1')).toBe('\u00ff\u00d8jpeg-bytes');

    await sampleStore.change(() => undefined);
    const after = (await sampleStore.read()).state;
    const { updated_at: newTime, ...rest } = after;
    const { updated_at: oldTime, ...before } = state;
    expect(rest).toEqual(before);
    expect(newTime).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}\+00:00$/);
    expect(newTime >= oldTime).toBe(true);
  });
});
