import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { type GraphConfig, WorkflowError } from '../../../src/server/providers/facebook.js';
import * as ig from '../../../src/server/providers/instagram.js';

const CONFIG: GraphConfig = { fbGraphVersion: 'v23.0', fbPageAccessToken: 'TOKEN', fbPageId: 'P', igUserId: 'IG1' };
const BASE = 'https://graph.facebook.com/v23.0';

type Call = { method: string; url: string; init: RequestInit; query: Record<string, string> };

function fakeFetch(...answers: Response[]) {
  const calls: Call[] = [];
  const fn = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    calls.push({
      method: init.method ?? 'GET',
      url: u.origin + u.pathname,
      init,
      query: Object.fromEntries(u.searchParams),
    });
    return answers.shift()!;
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const form = (call?: Call) => Object.fromEntries(call!.init.body as URLSearchParams);

describe('instagram client', () => {
  it('creates a photo container', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'C1' }));
    expect(await ig.createPhotoContainer(CONFIG, 'https://x/a.jpg', 'Hi', fn)).toBe('C1');
    expect([calls[0]?.method, calls[0]?.url]).toEqual(['POST', `${BASE}/IG1/media`]);
    expect(form(calls[0])).toEqual({ image_url: 'https://x/a.jpg', caption: 'Hi', access_token: 'TOKEN' });
  });

  it('creates a Reel container by link', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'C2' }));
    expect(await ig.createReelContainer(CONFIG, 'Cap', 'https://x/v.mp4', fn)).toBe('C2');
    const data = form(calls[0]);
    expect(data.media_type).toBe('REELS');
    expect(data.video_url).toBe('https://x/v.mp4');
    expect(data).not.toHaveProperty('upload_type');
  });

  it('does a resumable upload', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'C3' }), json({ success: true }));
    expect(await ig.createReelFromBytes(CONFIG, 'Cap', new Uint8Array([1, 2, 3, 4, 5]), fn)).toBe('C3');
    const [create, upload] = calls;
    expect(form(create).upload_type).toBe('resumable');
    expect(form(create).media_type).toBe('REELS');
    expect(form(create)).not.toHaveProperty('video_url');
    expect(upload?.url).toBe('https://rupload.facebook.com/ig-api-upload/v23.0/C3');
    expect(upload?.init.headers).toEqual({ Authorization: 'OAuth TOKEN', offset: '0', file_size: '5' });
    expect(upload?.init.body).toEqual(new Uint8Array([1, 2, 3, 4, 5]));
  });

  it('reads the container status', async () => {
    const { fn, calls } = fakeFetch(
      json({ status_code: 'IN_PROGRESS' }),
      json({ status_code: 'FINISHED' }),
      json({ status_code: 'WEIRD' }),
    );
    expect(await ig.containerStatus(CONFIG, 'C1', fn)).toBe('IN_PROGRESS');
    expect(await ig.containerStatus(CONFIG, 'C1', fn)).toBe('FINISHED');
    await expect(ig.containerStatus(CONFIG, 'C1', fn)).rejects.toBeInstanceOf(WorkflowError);
    expect([calls[0]?.method, calls[0]?.url]).toEqual(['GET', `${BASE}/C1`]);
    expect(calls[0]?.query).toEqual({ fields: 'status_code', access_token: 'TOKEN' });
  });

  it('publishes and gets the permalink', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'M1' }), json({ permalink: 'https://www.instagram.com/p/abc/' }));
    expect(await ig.publishContainer(CONFIG, 'C1', fn)).toBe('M1');
    expect(await ig.permalink(CONFIG, 'M1', fn)).toBe('https://www.instagram.com/p/abc/');
    expect(calls[0]?.url).toBe(`${BASE}/IG1/media_publish`);
    expect(form(calls[0])).toEqual({ creation_id: 'C1', access_token: 'TOKEN' });
    expect([calls[1]?.method, calls[1]?.url]).toEqual(['GET', `${BASE}/M1`]);
    expect(calls[1]?.query.fields).toBe('permalink');
  });

  it('reports errors and a missing account', async () => {
    const { fn } = fakeFetch(json({ error: { code: 100, error_subcode: 2207052 } }, 400));
    await expect(ig.createPhotoContainer(CONFIG, 'https://x/a.jpg', 'Hi', fn)).rejects.toThrow(/^Instagram media container failed \(400\)/);
    await expect(ig.createPhotoContainer({ ...CONFIG, igUserId: '' }, 'u', 'c', fn)).rejects.toBeInstanceOf(WorkflowError);
  });

  it('has the caption limit', () => {
    expect(ig.CAPTION_LIMIT).toBe(2200);
  });
});

async function image(width: number, height: number, channels: 3 | 4 = 3) {
  return sharp({ create: { width, height, channels, background: { r: 255, g: 0, b: 0, alpha: 1 } } })
    .png()
    .toBuffer();
}

async function pixel(data: Buffer, x: number, y: number) {
  const { data: raw, info } = await sharp(data).raw().toBuffer({ resolveWithObject: true });
  const i = (y * info.width + x) * info.channels;
  return [raw[i]!, raw[i + 1]!, raw[i + 2]!];
}

describe('prepareJpeg', () => {
  it('pads a tall 9:16 photo to 4:5', async () => {
    const data = await ig.prepareJpeg(await image(900, 1600));
    const meta = await sharp(data).metadata();
    expect(meta.format).toBe('jpeg');
    expect([meta.width, meta.height]).toEqual([1280, 1600]);
    expect(data.length).toBeLessThan(8 * 1024 * 1024);
    // The photo stays in the middle, padding goes to the sides.
    expect((await pixel(data, 640, 800))[0]).toBeGreaterThan(200);
    expect((await pixel(data, 5, 800))[1]).toBeGreaterThan(200);
  });

  it('pads a wide photo', async () => {
    const meta = await sharp(await ig.prepareJpeg(await image(3000, 1000, 4))).metadata();
    expect(meta.width! / meta.height!).toBeLessThanOrEqual(1.91);
    expect(meta.width).toBe(3000);
  });

  it('keeps an allowed shape', async () => {
    const meta = await sharp(await ig.prepareJpeg(await image(1000, 1000))).metadata();
    expect([meta.width, meta.height]).toEqual([1000, 1000]);
  });

  it('rejects a non-image', async () => {
    await expect(ig.prepareJpeg(new TextEncoder().encode('not an image'))).rejects.toBeInstanceOf(WorkflowError);
  });
});

describe('mediaStats', () => {
  const insights = {
    data: [
      { name: 'reach', values: [{ value: 90 }] },
      { name: 'views', values: [{ value: 120 }] },
      { name: 'saved', values: [{ value: 3 }] },
      { name: 'shares', total_value: { value: 1 } },
    ],
  };
  const likes = { like_count: 4, comments_count: 2 };
  const denied = { error: { code: 10, message: '(#10) Application does not have permission: instagram_manage_insights' } };

  it('reads likes, comments and insights', async () => {
    const { fn, calls } = fakeFetch(json(likes), json(insights));
    expect(await ig.mediaStats(CONFIG, 'm', fn)).toEqual({
      like_count: 4,
      comments_count: 2,
      reach: 90,
      views: 120,
      saved: 3,
      shares: 1,
    });
    expect(calls[0]?.query.fields).toBe('like_count,comments_count');
    expect(calls[1]?.url).toBe(`${BASE}/m/insights`);
    expect(calls[1]?.query.metric).toBe('reach,views,saved,shares');
  });

  it('keeps likes in the permission error', async () => {
    const { fn } = fakeFetch(json(likes), json(denied, 400));
    const error = await ig.mediaStats(CONFIG, 'm', fn).catch((e) => e);
    expect(error).toBeInstanceOf(ig.InsightsPermissionError);
    expect(error.partial.like_count).toBe(4);
  });

  it('raises a normal error for other failures', async () => {
    const { fn } = fakeFetch(json(likes), json({}, 500));
    const error = await ig.mediaStats(CONFIG, 'm', fn).catch((e) => e);
    expect(error).toBeInstanceOf(WorkflowError);
    expect(error).not.toBeInstanceOf(ig.InsightsPermissionError);
  });
});
