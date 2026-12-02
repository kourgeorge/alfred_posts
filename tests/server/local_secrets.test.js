import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { createServer } from '../../local/server.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-secrets-'));
const state = path.join(dir, 'state');
const env = { STUDIO_PASSWORD: 'pw', SESSION_SECRET: 'secret', STUDIO_STATE_DIR: state,
  STUDIO_SETTINGS_KEY: 'k'.repeat(40) };
let server; let base; let token; let client = 100;
const call = (p, { method = 'GET', value, auth = true } = {}) => fetch(base + p, { method,
  headers: { 'Content-Type': 'application/json', 'X-Real-IP': `10.1.0.${++client}`,
    ...(auth ? { Authorization: `Bearer ${token}` } : {}) },
  ...(value === undefined ? {} : { body: JSON.stringify(value) }) });

before(async () => {
  fs.mkdirSync(state, { recursive: true });
  server = createServer(env);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
  token = (await (await call('/api/login', { method: 'POST', value: { password: 'pw' }, auth: false })).json()).token;
});
after(() => { server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('a secret saved in the dashboard is stored encrypted and listed by name only', async () => {
  const login = await (await call('/api/login', { method: 'POST', value: { password: 'pw' }, auth: false })).json();
  assert.equal(login.backend, 'local');
  assert.equal((await call('/api/secrets/OPENAI_API_KEY', { method: 'PUT', value: { value: 'sk-plain-secret' } })).status, 204);
  const stored = fs.readFileSync(path.join(state, 'secrets.enc'), 'utf8');
  assert.ok(!stored.includes('sk-plain-secret'));
  const listed = await (await call('/api/secrets')).json();
  assert.ok(listed.secrets.some(item => item.name === 'OPENAI_API_KEY'));
  assert.ok(!JSON.stringify(listed).includes('sk-plain-secret'));
});

test('saving needs a long enough key and a value', async () => {
  assert.equal((await call('/api/secrets/TAVILY_API_KEY', { method: 'PUT', value: { value: ' ' } })).status, 400);
});

test('the dashboard shows Instagram and Telegram in local mode', () => {
  const app = readFileSync(new URL('../../web/app.js', import.meta.url), 'utf8');
  const api = readFileSync(new URL('../../web/api.js', import.meta.url), 'utf8');
  assert.match(api, /\['github', 'cloudflare', 'local'\]/);
  assert.match(app, /const local = \(\) => .* === 'local'/);
  // Instagram and the Telegram tab are hidden only for the Cloudflare install.
  assert.match(app, /const instagramReady = \(\) => !cloud\(\)/);
  assert.match(app, /\.\.\.\(cloud\(\)\?\[\]:\[\['telegram'/);
  const config = JSON.parse(readFileSync(new URL('../../web/public/config.local.json', import.meta.url), 'utf8'));
  assert.deepEqual(config, { gateway: 'same-origin', backend: 'local' });
  // The shipped config.json is untouched; the server build step copies the local one over it.
  const shipped = JSON.parse(readFileSync(new URL('../../web/public/config.json', import.meta.url), 'utf8'));
  assert.equal(shipped.backend, undefined);
  assert.doesNotMatch(app, /config\.local\.json/);
  assert.match(readFileSync(new URL('../../web/use-local-config.mjs', import.meta.url), 'utf8'), /config\.local\.json/);
});
