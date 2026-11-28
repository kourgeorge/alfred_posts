// One 2 MiB upload part must stay well inside Cloudflare's CPU limit: the gateway checks the
// base64 without decoding it and hands the same text to GitHub (no decode, encode or hash).
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import worker from '../gateway/worker.js';
import { UPLOAD_CHUNK, base64Size, createGateway } from '../gateway/core.js';

const env = { STUDIO_PASSWORD: 'test-password', SESSION_SECRET: 'test-signing-secret', GITHUB_TOKEN: 'server-only-github-key' };
const uploadId = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
const partPath = `/api/uploads/${uploadId}/parts/0`;
let client = 0;
function request(path, { method = 'GET', value, text, token } = {}) {
  return new Request(`https://gateway.example${path}`, { method, headers: {
    'Content-Type': 'application/json', Origin: 'https://alfstudio.kour.me', 'CF-Connecting-IP': `cpu-${++client}`,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }, ...(text !== undefined ? { body: text } : value === undefined ? {} : { body: JSON.stringify(value) }) });
}
async function login(handle = worker.fetch) {
  const response = await handle(request('/api/login', { method: 'POST', value: { password: env.STUDIO_PASSWORD } }), env);
  assert.equal(response.status, 200);
  return (await response.json()).token;
}

// A fake GitHub contents API that keeps what it is sent.
function fakeGitHub() {
  const files = new Map(); const sent = [];
  const upstream = mock.method(globalThis, 'fetch', async (url, options = {}) => {
    const path = new URL(url).pathname.replace('/repos/kourgeorge/alfred_posts_automation', '');
    if (!path) return Response.json({ private: true });
    if (options.method === 'PUT') {
      const input = JSON.parse(options.body); sent.push(input.content);
      if (files.has(path)) return new Response('', { status: 422 });
      const data = Buffer.from(input.content, 'base64');
      const sha = createHash('sha1').update(`blob ${data.length}\0`).update(data).digest('hex');
      files.set(path, { sha, size: data.length, data });
      return Response.json({ content: { sha, size: data.length } }, { status: 201 });
    }
    const file = files.get(path);
    return file ? Response.json({ sha: file.sha, size: file.size, encoding: 'base64', content: file.data.toString('base64') })
      : new Response('', { status: 404 });
  });
  return { files, sent, upstream };
}

// Counts base64 work on anything as large as an upload part.
function spyBase64() {
  const big = value => (value?.length ?? 0) > 1024 * 1024;
  const calls = { encode: 0, decode: 0 };
  const { btoa, atob } = globalThis;
  const { toBase64 } = Uint8Array.prototype; const { fromBase64 } = Uint8Array;
  const spies = [mock.method(globalThis, 'btoa', value => { if (big(value)) calls.encode++; return btoa(value); }),
    mock.method(globalThis, 'atob', value => { if (big(value)) calls.decode++; return atob(value); })];
  if (toBase64) spies.push(mock.method(Uint8Array.prototype, 'toBase64', function (...args) {
    if (big(this)) calls.encode++; return toBase64.apply(this, args); }));
  if (fromBase64) spies.push(mock.method(Uint8Array, 'fromBase64', (value, ...args) => {
    if (big(value)) calls.decode++; return fromBase64.call(Uint8Array, value, ...args); }));
  return { calls, restore: () => spies.forEach(spy => spy.mock.restore()) };
}

// What the gateway did per part before this fix: full anchored regex, decode, encode
// again to compare, a SHA-1 of the bytes, encode again for GitHub, JSON.stringify.
async function oldPartWork(text) {
  const value = JSON.parse(text);
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(value.content)) throw new Error('invalid');
  const bytes = Uint8Array.from(atob(value.content), c => c.charCodeAt(0));
  const encode = data => { let s = ''; for (let i = 0; i < data.length; i += 8192) s += String.fromCharCode(...data.subarray(i, i + 8192)); return btoa(s); };
  if (encode(bytes) !== value.content) throw new Error('invalid');
  const prefix = new TextEncoder().encode(`blob ${bytes.length}\0`);
  const object = new Uint8Array(prefix.length + bytes.length); object.set(prefix); object.set(bytes, prefix.length);
  await crypto.subtle.digest('SHA-1', object);
  return JSON.stringify({ branch: 'studio-state', message: 'Save private Studio upload', content: encode(bytes) });
}

test('a full 2 MiB part reaches GitHub as the same base64, stored byte for byte, without decoding or encoding', async () => {
  const token = await login();
  const github = fakeGitHub(); const spy = spyBase64();
  try {
    const bytes = randomBytes(UPLOAD_CHUNK); const content = bytes.toString('base64');
    const response = await worker.fetch(request(partPath, { method: 'PUT', token, value: { content } }), env);
    assert.equal(response.status, 200);
    assert.equal((await response.json()).size, UPLOAD_CHUNK);
    assert.deepEqual(spy.calls, { encode: 0, decode: 0 });
    assert.equal(github.sent.length, 1);
    assert.equal(github.sent[0], content); // the original text, not a re-encoding
    assert.ok(github.files.get(`/contents/uploads/${uploadId}/part-00.bin`).data.equals(bytes));
    // Sending the same part again is accepted (the file already holds these bytes).
    assert.equal((await worker.fetch(request(partPath, { method: 'PUT', token, value: { content } }), env)).status, 200);
    // And reading it back still works.
    spy.restore();
    const read = await worker.fetch(request(partPath, { token }), env);
    assert.equal((await read.json()).content, content);
  } finally { spy.restore(); github.upstream.mock.restore(); }
});

test('one part costs far less of the gateway\'s own time than before', async () => {
  const token = await login();
  const github = fakeGitHub();
  try {
    const text = JSON.stringify({ content: randomBytes(UPLOAD_CHUNK).toString('base64') });
    const time = async run => { const started = performance.now(); await run(); return performance.now() - started; };
    await oldPartWork(text);
    const before = Math.min(await time(() => oldPartWork(text)), await time(() => oldPartWork(text)));
    let after = Infinity;
    for (let i = 1; i <= 3; i++) {
      const path = `/api/uploads/${uploadId}/parts/${i}`;
      after = Math.min(after, await time(async () => assert.equal((await worker.fetch(request(path, { method: 'PUT', token, text }), env)).status, 200)));
    }
    console.log(`one 2 MiB part: before ${before.toFixed(1)} ms, after ${after.toFixed(1)} ms (includes the fake GitHub)`);
    assert.ok(after < before / 3, `after ${after} ms should be well under before ${before} ms`);
  } finally { github.upstream.mock.restore(); }
});

test('a backend that stores bytes (Cloudflare) still receives exactly the uploaded bytes', async () => {
  const stored = new Map();
  const handle = createGateway({ name: 'test', origins: () => ['https://alfstudio.kour.me'], configured: () => true, login: () => ({}),
    async writeUpload(_env, path, bytes) { stored.set(path, bytes); return { size: bytes.length }; } });
  const token = await login(handle);
  const bytes = randomBytes(UPLOAD_CHUNK - 1);
  const response = await handle(request(partPath, { method: 'PUT', token, value: { content: bytes.toString('base64') } }), env);
  assert.equal(response.status, 200);
  assert.ok(Buffer.from(stored.get(`uploads/${uploadId}/part-00.bin`)).equals(bytes));
});

test('the cheap base64 check accepts exactly what btoa writes', async () => {
  for (const length of [1, 2, 3, 4, 5, 6, 100]) {
    const content = randomBytes(length).toString('base64');
    assert.equal(base64Size(content), length);
  }
  for (const invalid of ['', 'YQ', 'YQ=', 'Y===', 'YR==', 'YWJ=', 'YQ==YQ==', '=YQ=', 'YQ =', 'YQ\n==', '!bad', 'YW-_', 'é===', null, 12])
    assert.equal(base64Size(invalid), -1, String(invalid));
  const token = await login();
  const github = fakeGitHub();
  try {
    for (const content of ['YR==', 'YQ=', 'YQ==YQ==', ' YQ=', 'YQ'])
      assert.equal((await worker.fetch(request(partPath, { method: 'PUT', token, value: { content } }), env)).status, 400);
    const tooLarge = Buffer.alloc(UPLOAD_CHUNK + 3).toString('base64');
    const response = await worker.fetch(request(partPath, { method: 'PUT', token, value: { content: tooLarge } }), env);
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error, 'This upload part is invalid.');
    assert.equal(github.sent.length, 0);
  } finally { github.upstream.mock.restore(); }
});
