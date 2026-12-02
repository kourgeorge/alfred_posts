// Facebook Graph API publishing (port of facebook.py). Plain fetch; tests pass a fake fetch.

export type FetchFn = typeof fetch;

/** The settings the Graph calls need. */
export interface GraphConfig {
  fbGraphVersion: string;
  fbPageAccessToken: string;
  fbPageId: string;
  igUserId?: string;
}

/** An expected failure with a message that is safe to show. */
export class WorkflowError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkflowError';
  }
}

async function send(
  fetchFn: FetchFn,
  url: string,
  body: URLSearchParams | FormData,
  what: string,
  timeoutMs: number,
): Promise<Record<string, unknown>> {
  const response = await fetchFn(url, { method: 'POST', body, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    throw new WorkflowError(`${what} failed (${response.status}): ${await response.text()}`);
  }
  return (await response.json()) as Record<string, unknown>;
}

/** Share the publisher's article/video and its Facebook link preview. */
export function postLinkToPage(config: GraphConfig, link: string, message: string, fetchFn: FetchFn = fetch) {
  return send(
    fetchFn,
    `https://graph.facebook.com/${config.fbGraphVersion}/${config.fbPageId}/feed`,
    new URLSearchParams({ message, link, access_token: config.fbPageAccessToken }),
    'Facebook post',
    60_000,
  );
}

/** Publish a photo post from raw bytes (used for images downloaded from Drive). */
export function postPhotoToPage(config: GraphConfig, image: Uint8Array, message: string, fetchFn: FetchFn = fetch) {
  const form = new FormData();
  form.set('message', message);
  form.set('access_token', config.fbPageAccessToken);
  form.set('source', new Blob([Buffer.from(image)]), 'image.jpg');
  return send(
    fetchFn,
    `https://graph.facebook.com/${config.fbGraphVersion}/${config.fbPageId}/photos`,
    form,
    'Facebook post',
    60_000,
  );
}

/** Publish a photo post by URL (question images live on Google's forms CDN). */
export function postPhotoUrlToPage(config: GraphConfig, imageUrl: string, message: string, fetchFn: FetchFn = fetch) {
  return send(
    fetchFn,
    `https://graph.facebook.com/${config.fbGraphVersion}/${config.fbPageId}/photos`,
    new URLSearchParams({ url: imageUrl, message, access_token: config.fbPageAccessToken }),
    'Facebook post',
    60_000,
  );
}

export function postVideoToPage(config: GraphConfig, video: Uint8Array, message: string, fetchFn: FetchFn = fetch) {
  const form = new FormData();
  form.set('description', message);
  form.set('access_token', config.fbPageAccessToken);
  form.set('source', new Blob([Buffer.from(video)]), 'video.mp4');
  return send(
    fetchFn,
    `https://graph-video.facebook.com/${config.fbGraphVersion}/${config.fbPageId}/videos`,
    form,
    'Facebook video post',
    300_000,
  );
}
