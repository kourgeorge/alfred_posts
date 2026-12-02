// Ported from tests/test_news.py and the news tests in tests/server/news_uploads.test.js.
import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { complete } from '../../../src/server/providers/openai.js';
import { NewsService, articleKey, fetchPublic, isGlobalIp, mediaPreview, pageMedia, publicAgent, publicLookup,
  publicUrl, sourceDate, type Fetcher, type NewsConfig } from '../../../src/server/providers/tavily-news.js';

const config: NewsConfig = { tavily_api_key: 'private-tavily-key', openai_api_key: 'private-ai-key', openai_model_image: 'photo-model' };
const story = { title: 'New bus service announced', url: 'https://www.ynet.co.il/transport/article/test',
  content: 'The transport authority announced a new bus service today. '.repeat(5),
  images: [{ url: 'https://images.example.com/bus.jpg', description: 'A bus at a stop' }] };
const published = () => new Date().toISOString();
const jpeg = () => sharp({ create: { width: 640, height: 360, channels: 3, background: '#789' } }).jpeg().toBuffer();

type Call = { url: string; options: RequestInit; body?: any };
/** A fake fetch that records requests and routes them by URL prefix. */
function network(routes: [string, (call: Call) => Response][]) {
  const calls: Call[] = [];
  const request = (async (url: string | URL | Request, options: RequestInit = {}) => {
    const call: Call = { url: String(url), options, body: typeof options.body === 'string' ? JSON.parse(options.body) : undefined };
    calls.push(call);
    for (const [prefix, reply] of routes) if (call.url.startsWith(prefix)) return reply(call);
    throw new Error(`Unexpected request to ${call.url}`);
  }) as typeof fetch;
  return { calls, request };
}
const tavily = (results?: (good: Record<string, unknown>) => unknown[]): [string, (call: Call) => Response] =>
  ['https://api.tavily.com/search', call => {
    expect((call.options.headers as Record<string, string>).Authorization).toBe('Bearer private-tavily-key');
    expect(call.body.time_range).toBe('week');
    expect(call.body.include_images && call.body.filter_by_published_date).toBe(true);
    const good = { ...story, published_date: published(),
      url: call.body.include_domains.includes('reuters.com') ? 'https://www.reuters.com/world/new-bus-service' : story.url };
    return Response.json({ results: results ? results(good) : [good] });
  }];
const ai = (text: string) => Response.json({ choices: [{ message: { content: text } }] });

/** A NewsService whose Tavily and OpenAI calls go to the fake network. */
function service(net: ReturnType<typeof network>, extra: ConstructorParameters<typeof NewsService>[1] = {}, cfg = config) {
  return new NewsService(cfg, { request: net.request, complete: (c, model, system, user) => complete(c, model, system, user, net.request), ...extra });
}

describe('search and candidates', () => {
  it('searches both regions and filters old, undated, untrusted and repeated articles', async () => {
    const net = network([tavily(good => [good, { ...good, url: `${good.url}?utm_source=email#top` },
      { ...good, url: `${good.url}-old`, published_date: new Date(Date.now() - 12 * 86400000).toISOString() },
      { ...good, url: `${good.url}-undated`, published_date: null },
      { ...good, url: 'https://127.0.0.1/private' }, { ...good, url: 'https://untrusted.example/news' }])]);
    const candidates = await service(net).candidates([]);
    expect(net.calls).toHaveLength(4);
    expect(new Set(candidates.map(c => c.region))).toEqual(new Set(['israel', 'world']));
    expect(candidates).toHaveLength(2);
    expect(await service(net).candidates(candidates.map(c => c.key))).toEqual([]);
  });

  it('failed searches are clear and never expose the API key', async () => {
    for (const status of [401, 403, 429, 432, 433, 500]) {
      const net = network([['https://api.tavily.com/search', () => new Response('private-tavily-key', { status })]]);
      await expect(service(net).search('news', [])).rejects.toSatisfy((e: Error) => e.constructor.name === 'UserError'
        && !e.message.includes('private-tavily-key'), String(status));
    }
    const offline = network([['https://api.tavily.com/', () => { throw new Error('private-tavily-key'); }]]);
    await expect(service(offline).search('news', [])).rejects.toThrow(/temporarily unavailable/);
    const none = network([]);
    await expect(service(none, {}, { ...config, tavily_api_key: null }).search('news', [])).rejects.toThrow(/Settings/);
    expect(none.calls).toHaveLength(0);
    const odd = network([['https://api.tavily.com/', () => Response.json({ nope: 1 })]]);
    await expect(service(odd).search('news', [])).rejects.toThrow(/unexpected response/);
  });
});

describe('prepare', () => {
  const fetcher: Fetcher = async (url, options) => {
    if (!options?.image) return new TextEncoder().encode('<meta property="og:image" content="https://images.example.com/bus.jpg">');
    expect(url).toBe('https://images.example.com/bus.jpg');
    return jpeg();
  };

  it('is grounded, attributed, and keeps the source for the reviewed link', async () => {
    const replies = ['{"ranked_ids":[0,1]}', 'דיווח חדש על קו אוטובוס'];
    const net = network([tavily(), ['https://api.openai.com/v1/chat/completions', () => ai(replies.shift()!)]]);
    const result = await service(net, { fetcher }).prepare([], 'My saved news voice, in Hebrew.', 'Prioritize public transport in Israel.');
    const openai = net.calls.filter(c => c.url.includes('openai'));
    expect(openai).toHaveLength(2);
    const ranking = openai[0]!.body.messages[0].content as string;
    expect(ranking.startsWith('Prioritize public transport in Israel.')).toBe(true);
    expect(ranking).toContain('"ranked_ids"');
    expect(openai[0]!.body.messages[1].content.startsWith('{"today": "')).toBe(true); // Python json.dumps spacing
    expect(openai[1]!.body.messages[0].content).toContain('My saved news voice');
    expect(openai[1]!.body.messages[0].content).toContain('NEWS ACCURACY RULES override all tone instructions');
    expect(openai[1]!.body.messages[1].content).toContain('The transport authority');
    expect(result.text.endsWith(story.url)).toBe(true);
    expect(result.text).toContain(`מקור: ${story.title}`);
    expect(result.preview.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(result.source).toMatchObject({ key: articleKey(story.url), url: story.url, publisher: 'ynet.co.il', region: 'israel',
      sha256: createHash('sha256').update(story.url).digest('hex'), media_kind: 'image', image_url: 'https://images.example.com/bus.jpg' });
    expect(result.source).not.toHaveProperty('preview');
  });

  it('an invalid selection or missing media never creates a draft', async () => {
    for (const selection of ['{}', '{"ranked_ids":[99]}', '{"ranked_ids":[true]}', '{"ranked_ids":[]}', 'not json']) {
      const net = network([tavily(), ['https://api.openai.com/', () => ai(selection)]]);
      let previewed = false;
      await expect(service(net, { fetcher: async () => { previewed = true; throw new Error(); } }).prepare([])).rejects.toThrow(Error);
      expect(previewed, selection).toBe(false);
    }
    const net = network([tavily(), ['https://api.openai.com/', () => ai('{"ranked_ids":[0]}')]]);
    await expect(service(net, { fetcher: async () => { throw new Error('offline'); } }).prepare([])).rejects.toThrow(/preview image/);
    expect(net.calls.filter(c => c.url.includes('openai'))).toHaveLength(1);
  });
});

describe('preview', () => {
  it('uses the publisher image and recognizes video without re-uploading it', async () => {
    const data = await jpeg();
    const fetcher: Fetcher = async (url, options) => {
      if (!options?.image) return new TextEncoder().encode('<meta property="og:image" content="/hero.jpg"><meta property="og:video" content="/video.mp4">');
      expect(url).toBe('https://www.ynet.co.il/hero.jpg');
      return data;
    };
    const result = await mediaPreview({ ...story, images: [] }, fetcher);
    expect(result?.preview.startsWith('data:image/jpeg;base64,')).toBe(true);
    expect(result?.media_kind).toBe('video');
    expect(result?.image_url).toBe('https://www.ynet.co.il/hero.jpg');
  });

  it('skips images that are too small or not pictures', async () => {
    const tiny = await sharp({ create: { width: 100, height: 100, channels: 3, background: '#000' } }).jpeg().toBuffer();
    expect(await mediaPreview(story, async (_, o) => o?.image ? tiny : new Uint8Array())).toBeNull();
    expect(await mediaPreview(story, async (_, o) => o?.image ? new TextEncoder().encode('nope') : new Uint8Array())).toBeNull();
  });

  it('reads Open Graph tags', () => {
    expect(pageMedia('<meta name="twitter:image" content="a.jpg"><meta property="og:type" content="video.other">'))
      .toEqual({ images: ['a.jpg'], hasVideo: true });
    expect(pageMedia('<meta property="og:image" content="x&amp;y">').images).toEqual(['x&y']);
  });
});

describe('URL rules', () => {
  it('only ordinary public https URLs are accepted', () => {
    for (const url of ['http://example.com', 'https://localhost', 'https://127.0.0.1/file', 'https://x.local/file',
      'https://user:password@example.com', 'https://example.com:8000', 'https://169.254.169.254/', 'https://[::1]/', 'https://10.0.0.1/',
      'https://127.1/', 'https://0x7f.1/', 'https://0177.0.0.1/', 'https://10.1/', 'https://192.168.1/', 'https://2130706433/',
      'https://127.0.0.1./', 'https://10.1.2.3./x', 'https://0x7f000001./', 'https://2130706433./', 'https://localhost./', 'https://127.0.0.1../'])
      expect(publicUrl(url), url).toBeNull();
    expect(publicUrl('https://example.com')).toBe('https://example.com/');
  });

  it('article keys ignore tracking, case of host and a trailing slash', () => {
    expect(articleKey('https://Example.com/a/?utm_source=x&fbclid=1&id=2')).toBe(articleKey('https://example.com/a?id=2'));
    expect(articleKey('https://example.com/a')).not.toBe(articleKey('https://example.com/b'));
  });

  it('reads ISO and email dates', () => {
    expect(sourceDate('2026-10-06T10:22:01Z')?.toISOString()).toBe('2026-10-06T10:22:01.000Z');
    expect(sourceDate('2026-10-06')?.toISOString()).toBe('2026-10-06T00:00:00.000Z');
    expect(sourceDate('Tue, 06 Oct 2026 10:22:01 GMT')?.toISOString()).toBe('2026-10-06T10:22:01.000Z');
    expect(sourceDate('yesterday')).toBeNull();
    expect(sourceDate(null)).toBeNull();
  });

  it('classifies addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '169.254.169.254', '100.64.0.1', '::1', '::ffff:127.0.0.1', 'fe80::1', 'fc00::1', '2002:7f00:1::'])
      expect(isGlobalIp(ip), ip).toBe(false);
    for (const ip of ['93.184.216.34', '8.8.8.8', '2606:4700::1111']) expect(isGlobalIp(ip), ip).toBe(true);
    expect(isGlobalIp('example.com')).toBeNull();
  });
});

describe('downloads refuse private addresses', () => {
  const lookup = (addresses: string[]) => {
    const asked: string[] = [];
    const resolve = async (name: string) => { asked.push(name); return addresses; };
    return { asked, resolve };
  };
  const run = (resolve: (name: string) => Promise<string[]>, all = false) => new Promise<{ error: Error | null; result?: unknown }>(done =>
    publicLookup(resolve)('news.example.com', { all }, (error, address, family) => done({ error, result: all ? address : [address, family] })));

  it('the lookup refuses a name that points to a private, loopback or link-local address', async () => {
    for (const address of ['127.0.0.1', '10.0.0.5', '192.168.1.20', '169.254.169.254', '::1']) {
      const { error } = await run(lookup([address]).resolve);
      expect(error?.message, address).toMatch(/not public/);
    }
    // One private answer among public ones is enough to refuse.
    expect((await run(lookup(['93.184.216.34', '10.0.0.5']).resolve)).error?.message).toMatch(/not public/);
    expect((await run(async () => [])).error?.message).toMatch(/not public/);
  });

  it('the lookup hands the checked public addresses to the socket', async () => {
    expect(await run(lookup(['93.184.216.34']).resolve)).toEqual({ error: null, result: ['93.184.216.34', 4] });
    expect(await run(lookup(['93.184.216.34', '2606:4700::1111']).resolve, true)).toEqual({ error: null,
      result: [{ address: '93.184.216.34', family: 4 }, { address: '2606:4700::1111', family: 6 }] });
  });

  it('a news link whose name resolves to a private address is refused before any connection', async () => {
    const { asked, resolve } = lookup(['10.0.0.5']);
    const agent = publicAgent(resolve);
    try {
      await expect(fetchPublic('https://intranet-lookalike.example.com/story', { dispatcher: agent })).rejects.toThrow(/not public/);
      expect(asked).toEqual(['intranet-lookalike.example.com']);
      await expect(fetchPublic('https://127.0.0.1/story', { dispatcher: agent })).rejects.toThrow(/not public/);
      expect(asked).toHaveLength(1); // refused by the URL rules, never looked up
    } finally { await agent.close(); }
  });

  it('a redirect to a private address is refused, and no credentials are sent', async () => {
    const net = network([['https://example.com/preview', () => new Response(null, { status: 302, headers: { Location: 'https://127.0.0.1/private' } })]]);
    await expect(fetchPublic('https://example.com/preview', { fetchImpl: net.request })).rejects.toThrow(/not public/);
    expect(net.calls).toHaveLength(1);
    expect(net.calls[0]!.options.redirect).toBe('manual');
    expect(Object.keys(net.calls[0]!.options.headers as object)).toEqual(['User-Agent']);
  });

  it('checks the type and size of what it downloads', async () => {
    const page = (type: string, size = 10) => network([['https://example.com/', () => new Response(new Uint8Array(size), { headers: { 'Content-Type': type } })]]);
    expect((await fetchPublic('https://example.com/a', { fetchImpl: page('text/html; charset=utf-8').request })).length).toBe(10);
    await expect(fetchPublic('https://example.com/a', { fetchImpl: page('application/pdf').request })).rejects.toThrow(/page is unavailable/);
    await expect(fetchPublic('https://example.com/a', { image: true, fetchImpl: page('text/html').request })).rejects.toThrow(/preview is unavailable/);
    await expect(fetchPublic('https://example.com/a', { fetchImpl: page('text/html', 1024 * 1024 + 1).request })).rejects.toThrow(/too large/);
    const loop = network([['https://example.com/', () => new Response(null, { status: 302, headers: { Location: 'https://example.com/again' } })]]);
    await expect(fetchPublic('https://example.com/a', { fetchImpl: loop.request })).rejects.toThrow(/redirected too many times/);
    expect(loop.calls).toHaveLength(4);
  });
});
