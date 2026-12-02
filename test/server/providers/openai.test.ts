// Ported from tests/models.test.js and the OpenAI base-URL checks.
import { describe, expect, it } from 'vitest';
import { complete, modelRequest, openaiBaseUrl, testConnection, textModel } from '../../../src/server/providers/openai.js';

type Call = { url: string; options: RequestInit };
const fake = (handler: (url: string, options: RequestInit) => Response | Promise<Response>) => {
  const calls: Call[] = [];
  const request = (async (url: string | URL | Request, options: RequestInit = {}) => {
    calls.push({ url: String(url), options });
    return handler(String(url), options);
  }) as typeof fetch;
  return { calls, request };
};
const body = (call: Call | undefined) => JSON.parse(String(call?.options.body));
const auth = (call: Call | undefined) => (call?.options.headers as Record<string, string>).Authorization;

describe('model list', () => {
  it('uses fresh account models and excludes specialized or shut-down models', async () => {
    for (const id of ['gpt-4.1-mini', 'gpt-5-mini', 'gpt-6-future', 'o3', 'o4-mini']) expect(textModel(id), id).toBe(true);
    for (const id of ['gpt-image-1', 'gpt-4o-audio-preview', 'gpt-5-pro', 'gpt-5.2-codex', 'gpt-4o-search-preview',
      'o3-deep-research', 'o1-preview', 'text-embedding-3-small', 'gpt-4/invalid']) expect(textModel(id), id).toBe(false);
    const { calls, request } = fake(() => Response.json({ data: [{ id: 'gpt-6-future' }, { id: 'gpt-4.1-mini' },
      { id: 'gpt-4.1-mini' }, { id: 'gpt-4o', shutdown_date: '2020-01-01' }, { id: 'gpt-image-1' }] }));
    const result = await modelRequest('private-key', undefined, request);
    expect(result.ids).toEqual(['gpt-4.1-mini', 'gpt-6-future']);
    expect(calls[0]?.url).toBe('https://api.openai.com/v1/models');
    expect(auth(calls[0])).toBe('Bearer private-key');
    expect(JSON.stringify(result)).not.toContain('private-key');
  });

  it('save checks the real caption endpoint', async () => {
    const { calls, request } = fake(url => Response.json(url.endsWith('/models')
      ? { data: [{ id: 'gpt-5-mini' }] } : { choices: [{ message: { content: 'OK' } }] }));
    await modelRequest('private-key', 'gpt-5-mini', request);
    expect(calls[1]?.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(body(calls[1]).model).toBe('gpt-5-mini');
    expect(body(calls[1]).messages[0].role).toBe('system');
    calls.length = 0;
    await expect(modelRequest('private-key', 'gpt-4.1', request)).rejects.toThrow(/no longer available/);
    expect(calls).toHaveLength(1);
    const broken = fake(url => url.endsWith('/models') ? Response.json({ data: [{ id: 'gpt-5-mini' }] })
      : new Response('sensitive provider error', { status: 400 }));
    await expect(modelRequest('private-key', 'gpt-5-mini', broken.request)).rejects.toThrow(/Could not use this model/);
  });

  it('errors are safe and an empty catalog cannot be saved', async () => {
    await expect(modelRequest('', undefined, fake(() => { throw new Error('no request'); }).request)).rejects.toThrow(/API key/);
    await expect(modelRequest('private-key', undefined, fake(() => new Response('secret', { status: 401 })).request)).rejects.toThrow(/Could not load/);
    await expect(modelRequest('private-key', undefined, fake(() => Response.json({ data: [] })).request)).rejects.toThrow(/No text models/);
  });

  it('an empty base URL uses OpenAI; a set one is used for the list and the check', async () => {
    const { calls, request } = fake(url => Response.json(url.endsWith('/models')
      ? { data: [{ id: 'gpt-5-mini' }, { id: 'my-litellm-alias' }] } : { choices: [{ message: { content: 'OK' } }] }));
    await modelRequest('private-key', undefined, request, '');
    expect(calls.map(c => c.url)).toEqual(['https://api.openai.com/v1/models']);
    calls.length = 0;
    const result = await modelRequest('private-key', 'my-litellm-alias', request, 'https://litellm.example.com/v1/');
    expect(calls.map(c => c.url)).toEqual(['https://litellm.example.com/v1/models', 'https://litellm.example.com/v1/chat/completions']);
    expect(result.ids).toEqual(['gpt-5-mini', 'my-litellm-alias']);
    await expect(modelRequest('private-key', undefined, request, 'http://litellm.example.com')).rejects.toThrow(/not valid/);
  });

  it('base URL rules', () => {
    expect(openaiBaseUrl('')).toBe('https://api.openai.com/v1');
    expect(openaiBaseUrl('http://localhost:4000/v1/')).toBe('http://localhost:4000/v1');
    for (const bad of ['http://example.com', 'https://user:pw@example.com', 'https://example.com/v1?x=1', 'ftp://x', 'nonsense'])
      expect(() => openaiBaseUrl(bad), bad).toThrow(/not valid/);
  });
});

describe('Test button', () => {
  it('reports the model count, a rejected key, and an unreachable server', async () => {
    const ok = fake(() => Response.json({ data: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] }));
    expect(await testConnection('private-key', 'https://litellm.example.com', ok.request)).toEqual({ ok: true, models: 3 });
    expect(ok.calls[0]?.url).toBe('https://litellm.example.com/models');
    expect(auth(ok.calls[0])).toBe('Bearer private-key');
    expect(await testConnection('private-key', '', ok.request)).toEqual({ ok: true, models: 3 });
    expect(ok.calls[1]?.url).toBe('https://api.openai.com/v1/models');
    expect(await testConnection('private-key', '', fake(() => new Response('private-key echoed', { status: 401 })).request))
      .toEqual({ ok: false, reason: 'unauthorized', status: 401 });
    expect(await testConnection('private-key', 'https://nowhere.example.com', fake(() => { throw new TypeError('fetch failed'); }).request))
      .toEqual({ ok: false, reason: 'unreachable' });
    expect(await testConnection('private-key', 'ftp://x')).toEqual({ ok: false, reason: 'bad_url' });
    expect(await testConnection('', '')).toEqual({ ok: false, reason: 'no_key' });
    expect(await testConnection('private-key', '', fake(() => Response.json({ nope: 1 })).request)).toEqual({ ok: false, reason: 'invalid' });
  });
});

describe('complete', () => {
  const config = { openai_api_key: 'private-ai-key' };
  it('sends the accuracy rules and returns the stripped text', async () => {
    const { calls, request } = fake(() => Response.json({ choices: [{ message: { content: '  caption \n' } }] }));
    expect(await complete(config, 'photo-model', 'My instructions', 'Today', request)).toBe('caption');
    expect(calls[0]?.url).toBe('https://api.openai.com/v1/chat/completions');
    expect(auth(calls[0])).toBe('Bearer private-ai-key');
    expect(body(calls[0]).model).toBe('photo-model');
    expect(body(calls[0]).messages[0].content.startsWith('My instructions')).toBe(true);
    expect(body(calls[0]).messages[0].content).toContain('כללי דיוק מחייבים');
    expect(body(calls[0]).messages[1].content).toBe('Today');
  });

  it('never repeats the provider body in errors', async () => {
    await expect(complete(config, 'm', 's', 'u', fake(() => new Response('echo private-ai-key', { status: 500 })).request))
      .rejects.toThrow(/^OpenAI request failed \(500\)\.$/);
    await expect(complete(config, 'm', 's', 'u', fake(() => Response.json({ choices: [] })).request))
      .rejects.toThrow(/unexpected response/);
  });
});
