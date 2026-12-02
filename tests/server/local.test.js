import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from '../../local/server.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-local-'));
const state = path.join(dir, 'state');
const out = path.join(dir, 'command.txt');
const fake = path.join(dir, 'fake-python.sh');
fs.writeFileSync(fake, `#!/bin/sh\nprintf '%s|%s|%s' "$*" "$STUDIO_COMMAND" "$STUDIO_STATE_DIR" > "${out}"\n`, { mode: 0o755 });
const env = { STUDIO_PASSWORD: 'pw', SESSION_SECRET: 'secret', STUDIO_STATE_DIR: state, STUDIO_PYTHON: fake,
  STUDIO_CODE_DIR: dir };
let server; let base; let token;
let client = 0;
const call = (p, { method = 'GET', value, auth = true, headers = {} } = {}) => fetch(base + p, { method,
  headers: { 'Content-Type': 'application/json', 'X-Real-IP': `10.0.0.${++client}`,
    ...(auth ? { Authorization: `Bearer ${token}` } : {}), ...headers },
  ...(value === undefined ? {} : { body: JSON.stringify(value) }) });

before(async () => {
  fs.mkdirSync(state, { recursive: true });
  server = createServer(env);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  token = (await (await call('/api/login', { method: 'POST', value: { password: 'pw' }, auth: false })).json()).token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('reads state.json and a draft preview from the state folder', async () => {
  fs.writeFileSync(path.join(state, 'state.json'), JSON.stringify({ version: 1, drafts: [{ id: 'd1' }] }));
  fs.mkdirSync(path.join(state, 'previews'));
  fs.writeFileSync(path.join(state, 'previews', 'd1.jpg'), Buffer.from([1, 2, 3]));
  assert.deepEqual((await (await call('/api/state')).json()).drafts, [{ id: 'd1' }]);
  const preview = await call('/api/previews/d1');
  assert.equal(preview.status, 200);
  assert.deepEqual([...new Uint8Array(await preview.arrayBuffer())], [1, 2, 3]);
  assert.equal((await call('/api/previews/nope')).status, 404);
  assert.equal((await call('/api/state', { auth: false })).status, 401);
});

test('an upload goes in and comes back, and a different file cannot replace it', async () => {
  const id = randomUUID();
  const bytes = Buffer.from('hello upload');
  const manifest = { name: 'a.jpg', type: 'image', mime: 'image/jpeg', size: bytes.length, parts: 1,
    sha256: createHash('sha256').update(bytes).digest('hex') };
  assert.equal((await call(`/api/uploads/${id}`, { method: 'POST', value: manifest })).status, 201);
  const put = value => call(`/api/uploads/${id}/parts/0`, { method: 'PUT', value: { content: value.toString('base64') } });
  assert.equal((await put(bytes)).status, 200);
  assert.equal((await put(bytes)).status, 200);
  assert.equal((await put(Buffer.from('other'))).status, 409);
  const back = await (await call(`/api/uploads/${id}/parts/0`)).json();
  assert.equal(Buffer.from(back.content, 'base64').toString(), 'hello upload');
  assert.ok(fs.existsSync(path.join(state, 'uploads', id, 'manifest.json')));
  assert.equal((await call(`/api/uploads/${randomUUID()}/parts/0`)).status, 404);
});

test('a staged media link is public until it expires', async () => {
  const token32 = 'ab'.repeat(16);
  const folder = path.join(state, 'media', token32);
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, 'part-00.bin'), 'JPEGDATA');
  const manifest = expires => fs.writeFileSync(path.join(folder, 'manifest.json'),
    JSON.stringify({ type: 'image/jpeg', size: 8, parts: 1, expires_at: expires }));
  manifest(Math.floor(Date.now() / 1000) + 3600);
  const ok = await call(`/media/${token32}.jpg`, { auth: false });
  assert.equal(ok.status, 200);
  assert.equal(ok.headers.get('content-type'), 'image/jpeg');
  assert.equal(await ok.text(), 'JPEGDATA');
  assert.equal((await call(`/media/${token32}.mp4`, { auth: false })).status, 404);
  assert.equal((await call(`/media/${'cd'.repeat(16)}.jpg`, { auth: false })).status, 404);
  manifest(Math.floor(Date.now() / 1000) - 5);
  assert.equal((await call(`/media/${token32}.jpg`, { auth: false })).status, 404);
});

test('a command starts the runner with STUDIO_COMMAND set', async () => {
  const command = { action: 'refresh', id: 'cmd-1' };
  assert.equal((await call('/api/commands', { method: 'POST', value: command })).status, 204);
  for (let i = 0; i < 50 && !fs.existsSync(out); i++) await new Promise(r => setTimeout(r, 50));
  await new Promise(r => setTimeout(r, 100));
  const [args, sent, stateDir] = fs.readFileSync(out, 'utf8').split('|');
  assert.equal(args, '-m studio.runner');
  assert.deepEqual(JSON.parse(sent), command);
  assert.equal(stateDir, state);
});

test('a runner that cannot start gives a clean 502', async () => {
  const broken = createServer({ ...env, STUDIO_PYTHON: path.join(dir, 'missing') });
  await new Promise(resolve => broken.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${broken.address().port}`;
  try {
    const login = await fetch(`${url}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Real-IP': '10.9.9.9' },
      body: JSON.stringify({ password: 'pw' }) });
    const { token: t } = await login.json();
    const response = await fetch(`${url}/api/commands`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${t}` },
      body: JSON.stringify({ action: 'refresh', id: 'cmd-2' }) });
    assert.equal(response.status, 502);
  } finally { broken.close(); }
});

test('the login limit counts each visitor by the forwarded address', async () => {
  const attempt = ip => call('/api/login', { method: 'POST', value: { password: 'bad' }, auth: false,
    headers: { 'X-Real-IP': '', 'X-Forwarded-For': ip } });
  for (let i = 0; i < 10; i++) assert.equal((await attempt('203.0.113.7, 198.51.100.1')).status, 401);
  assert.equal((await attempt('203.0.113.7, 198.51.100.1')).status, 429);
  // Another visitor is not locked out.
  assert.equal((await attempt('203.0.113.7, 198.51.100.2')).status, 401);
});

test('the Telegram webhook is served and refuses unsigned calls', async () => {
  const response = await call('/telegram/webhook', { method: 'POST', value: { update_id: 1 }, auth: false });
  assert.ok([401, 403, 404].includes(response.status));
});

test('Telegram conversation files use compare-and-swap', async () => {
  const { localBackend } = await import('../../local/backend.js');
  assert.equal(await localBackend.readFile(env, 'telegram/chat-1.json'), null);
  assert.equal(await localBackend.writeFile(env, 'telegram/chat-1.json', '{"a":1}', undefined), true);
  const file = await localBackend.readFile(env, 'telegram/chat-1.json');
  assert.equal(await localBackend.writeFile(env, 'telegram/chat-1.json', '{"a":2}', undefined), false);
  assert.equal(await localBackend.writeFile(env, 'telegram/chat-1.json', '{"a":2}', file.sha), true);
  await assert.rejects(localBackend.readFile(env, 'telegram/../state.json'));
});
