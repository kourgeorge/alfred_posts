import { describe, expect, it } from 'vitest';
import {
  type GraphConfig,
  WorkflowError,
  postLinkToPage,
  postPhotoToPage,
  postPhotoUrlToPage,
  postVideoToPage,
} from '../../../src/server/providers/facebook.js';

const CONFIG: GraphConfig = { fbGraphVersion: 'v23.0', fbPageAccessToken: 'TOKEN', fbPageId: 'PAGE' };

function fakeFetch(...answers: Response[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fn = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return answers.shift()!;
  }) as unknown as typeof fetch;
  return { fn, calls };
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

describe('facebook', () => {
  it('posts a link', async () => {
    const { fn, calls } = fakeFetch(json({ id: '1_2' }));
    expect(await postLinkToPage(CONFIG, 'https://x/a', 'Hi', fn)).toEqual({ id: '1_2' });
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v23.0/PAGE/feed');
    expect(Object.fromEntries(calls[0]!.init.body as URLSearchParams)).toEqual({
      message: 'Hi',
      link: 'https://x/a',
      access_token: 'TOKEN',
    });
  });

  it('posts a photo by URL', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'p' }));
    await postPhotoUrlToPage(CONFIG, 'https://x/a.jpg', 'Hi', fn);
    expect(calls[0]?.url).toBe('https://graph.facebook.com/v23.0/PAGE/photos');
    expect((calls[0]!.init.body as URLSearchParams).get('url')).toBe('https://x/a.jpg');
  });

  it('uploads photo and video bytes as a form', async () => {
    const { fn, calls } = fakeFetch(json({ id: 'p' }), json({ id: 'v' }));
    await postPhotoToPage(CONFIG, new Uint8Array([1, 2]), 'Hi', fn);
    await postVideoToPage(CONFIG, new Uint8Array([3]), 'Vid', fn);
    expect(calls[1]?.url).toBe('https://graph-video.facebook.com/v23.0/PAGE/videos');
    const photo = calls[0]!.init.body as FormData;
    expect(photo.get('message')).toBe('Hi');
    expect((photo.get('source') as File).name).toBe('image.jpg');
    const video = calls[1]!.init.body as FormData;
    expect(video.get('description')).toBe('Vid');
    expect((video.get('source') as File).size).toBe(1);
  });

  it('raises a clear error when Facebook refuses', async () => {
    const { fn } = fakeFetch(json({ error: { code: 190 } }, 400), json({}, 500));
    await expect(postLinkToPage(CONFIG, 'u', 'm', fn)).rejects.toThrow(/^Facebook post failed \(400\): /);
    await expect(postVideoToPage(CONFIG, new Uint8Array(), 'm', fn)).rejects.toBeInstanceOf(WorkflowError);
  });
});
