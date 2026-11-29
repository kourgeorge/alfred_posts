// The OpenAI-compatible base URL (LiteLLM) in the Cloudflare server, with HTTP mocked.
import { test, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { complete } from '../../server/content.js';
import { Studio } from '../../server/service.js';
import { MemoryStore } from '../../server/store.js';
import { providerConfig, captureSettings } from '../../server/settings.js';
import { validateCommand, secrets } from '../../gateway/core.js';

afterEach(() => mock.restoreAll());

function chat() {
  const urls = [];
  mock.method(globalThis, 'fetch', async (url, options) => {
    urls.push([String(url), options.headers.Authorization]);
    return Response.json({ choices: [{ message: { content: ' Caption ' } }] });
  });
  return urls;
}

test('an empty base URL hits api.openai.com and a set one is used for completions', async () => {
  const urls = chat();
  assert.equal(await complete({ openai_api_key: 'k1' }, 'm', 's', 'u'), 'Caption');
  assert.equal(await complete({ openai_api_key: 'k2', openai_base_url: '' }, 'm', 's', 'u'), 'Caption');
  await complete({ openai_api_key: 'k3', openai_base_url: 'https://litellm.example.com/v1/' }, 'm', 's', 'u');
  assert.deepEqual(urls, [['https://api.openai.com/v1/chat/completions', 'Bearer k1'],
    ['https://api.openai.com/v1/chat/completions', 'Bearer k2'], ['https://litellm.example.com/v1/chat/completions', 'Bearer k3']]);
});

test('a bad base URL is refused before any request', async () => {
  const urls = chat();
  await assert.rejects(complete({ openai_api_key: 'k', openai_base_url: 'http://litellm.example.com' }, 'm', 's', 'u'), /not valid/);
  assert.equal(urls.length, 0);
});

test('the setting is saved, shown, and passed to the provider config; the key is not shown', () => {
  assert.ok(secrets.has('OPENAI_BASE_URL'));
  assert.equal(providerConfig({ OPENAI_BASE_URL: 'https://litellm.example.com' }).openai_base_url, 'https://litellm.example.com');
  assert.equal(providerConfig({}).openai_base_url, '');
  const state = {};
  captureSettings(state, { OPENAI_BASE_URL: ' https://litellm.example.com ', OPENAI_API_KEY: 'private-key' });
  assert.equal(state.connection_settings.values.OPENAI_BASE_URL, 'https://litellm.example.com');
  assert.ok(!JSON.stringify(state).includes('private-key'));
});

test('the Test command and the model list use the saved server and report OK, 401 and unreachable', async () => {
  const calls = [];
  let mode = 'ok';
  mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push([String(url), options.headers.Authorization]);
    if (mode === 'down') throw new TypeError('fetch failed');
    if (mode === '401') return new Response('Bearer private-key', { status: 401 });
    return Response.json({ data: [{ id: 'a' }, { id: 'b' }] });
  });
  const store = new MemoryStore();
  const app = new Studio(store, () => assert.fail('no media'), { openaiKey: async () => 'private-key',
    openaiBase: async () => 'https://litellm.example.com/v1', clock: () => new Date(Date.UTC(2026, 10, 29)) });
  assert.equal(validateCommand({ id: 'test-openai-1', action: 'test_openai' }).action, 'test_openai');
  await app.command({ id: 'test-openai-1', action: 'test_openai' });
  assert.equal(store.state.openai_test.ok, true);
  assert.equal(store.state.openai_test.models, 2);
  mode = '401';
  await app.command({ id: 'test-openai-2', action: 'test_openai' });
  assert.deepEqual([store.state.openai_test.ok, store.state.openai_test.reason, store.state.openai_test.status], [false, 'unauthorized', 401]);
  mode = 'down';
  await app.command({ id: 'test-openai-3', action: 'test_openai' });
  assert.equal(store.state.openai_test.reason, 'unreachable');
  mode = 'ok';
  await app.command({ id: 'refresh-1', action: 'refresh_models' });
  assert.deepEqual(store.state.model_catalog.ids, ['a', 'b']);
  assert.ok(calls.every(([url, auth]) => url === 'https://litellm.example.com/v1/models' && auth === 'Bearer private-key'));
  assert.ok(!JSON.stringify(store.state).includes('private-key'));
});
