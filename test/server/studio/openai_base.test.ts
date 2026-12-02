// The OpenAI-compatible base URL (LiteLLM), with HTTP mocked. Also the upload checks.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { complete, questionText, schedulePrompt, today } from '../../../src/server/studio/content.js';
import { openaiBaseUrl } from '../../../src/server/studio/openai_base.js';
import { imageFormat, validateId, validateManifest, validateMedia } from '../../../src/server/studio/uploads.js';

afterEach(() => vi.restoreAllMocks());

function chat(): [string, string][] {
  const calls: [string, string][] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, options) => {
    const headers = (options?.headers ?? {}) as Record<string, string>;
    calls.push([String(url), headers.Authorization ?? '']);
    return Response.json({ choices: [{ message: { content: ' Caption ' } }] });
  });
  return calls;
}

describe('base URL', () => {
  const config = { timezone: 'UTC' };

  it('an empty base URL hits api.openai.com and a set one is used for completions', async () => {
    const calls = chat();
    expect(await complete({ ...config, openai_api_key: 'k1' }, 'm', 's', 'u')).toBe('Caption');
    expect(await complete({ ...config, openai_api_key: 'k2', openai_base_url: '' }, 'm', 's', 'u')).toBe('Caption');
    await complete({ ...config, openai_api_key: 'k3', openai_base_url: 'https://litellm.example.com/v1/' }, 'm', 's', 'u');
    expect(calls).toEqual([['https://api.openai.com/v1/chat/completions', 'Bearer k1'],
      ['https://api.openai.com/v1/chat/completions', 'Bearer k2'], ['https://litellm.example.com/v1/chat/completions', 'Bearer k3']]);
  });

  it('a bad base URL is refused before any request', async () => {
    const calls = chat();
    await expect(complete({ ...config, openai_api_key: 'k', openai_base_url: 'http://litellm.example.com' }, 'm', 's', 'u')).rejects.toThrow(/not valid/);
    expect(calls).toHaveLength(0);
    expect(openaiBaseUrl('http://localhost:4000/v1/')).toBe('http://localhost:4000/v1');
  });

  it('a failed request does not keep the provider body', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('Bearer secret', { status: 401 }));
    await expect(complete({ ...config, openai_api_key: 'k' }, 'm', 's', 'u')).rejects.toThrow('OpenAI request failed (401).');
  });
});

describe('post text', () => {
  it('builds the quiz from the source strings and adds schedule instructions', async () => {
    const config = { timezone: 'UTC' };
    const text = await questionText(config, { form_title: 'Signs', question: { text: 'What is this?' }, answers: ['A', 'B'] },
      null, async () => 'Intro');
    expect(text.startsWith('Intro\n\nWhat is this?\n1. A\n2. B\n\n')).toBe(true);
    expect(schedulePrompt('image', 'Base', '  Sign.  ')).toMatch(/^Base\n\nInstructions for this scheduled post:\nSign\.\n/);
    expect(schedulePrompt('image', 'Base', '  ')).toBe('Base');
    expect(today(config, new Date('2026-01-05T23:30:00Z'))).toBe('2026-01-05');
    expect(today({ timezone: 'Asia/Jerusalem' }, new Date('2026-01-05T23:30:00Z'))).toBe('2026-01-06');
  });
});

describe('uploads', () => {
  const id = '12345678-1234-1234-1234-123456789abc';
  const manifest = { id, name: 'a.jpg', type: 'image', mime: 'image/jpeg', size: 10, parts: 1, sha256: 'a'.repeat(64) };

  it('checks ids, manifests and file signatures', async () => {
    expect(validateId(id)).toBe(id);
    expect(() => validateId('x')).toThrow(/valid uploaded file/);
    expect(validateManifest(manifest, id)).toBe(manifest);
    expect(() => validateManifest({ ...manifest, name: 'a.png' }, id)).toThrow(/JPG, PNG/);
    expect(() => validateManifest({ ...manifest, size: 11 * 1024 * 1024, parts: 6 }, id)).toThrow(/under 10 MB/);
    expect(() => validateManifest({ ...manifest, parts: 2 }, id)).toThrow(/incomplete/);
    expect(imageFormat(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe('image/jpeg');
    expect(imageFormat(new Uint8Array(4))).toBeNull();
    const images = { info: async () => ({}) };
    await expect(validateMedia({ type: 'image', mime: 'image/png' }, Uint8Array.from([0xff, 0xd8, 0xff, 0]), images)).rejects.toThrow(/still JPG/);
    await expect(validateMedia({ type: 'video', mime: 'video/mp4' }, new Uint8Array(40), images)).rejects.toThrow(/valid MP4/);
    await expect(validateMedia({ type: 'image', mime: 'image/jpeg' }, Uint8Array.from([0xff, 0xd8, 0xff, 0]), images)).resolves.toBeUndefined();
  });
});
