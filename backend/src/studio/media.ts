// Prepare content with the providers, then publish the same source (port of studio/media.py).
// Providers are passed in (`deps`), so tests use fakes and never reach the network.
import { createHash } from 'node:crypto';
import * as facebook from '../providers/facebook.js';
import { WorkflowError } from '../providers/facebook.js';
import { Google, questionsWithImages, questionKey } from '../providers/google.js';
import * as images from '../providers/images.js';
import * as instagram from '../providers/instagram.js';
import { NewsService } from '../providers/tavily-news.js';
import { publicUrl } from '../providers/tavily-news.js';
import { mediaUrl } from '../store.js';
import * as content from './content.js';
import { instagramCaptionText } from './instagram_text.js';
import type { StudioConfig } from './settings.js';
import { readUpload, validateDescription, type UploadStore } from './uploads.js';
import { UserError, readLimited } from './util.js';

type Json = Record<string, any>;

export const VIDEO_LINK_TTL = 6 * 3600; // Reels may take a while; the link is removed once Instagram finishes.
const GOOGLE_HOSTS = ['.googleusercontent.com', '.ggpht.com', '.google.com'];

/** Instagram was asked to publish but did not confirm; never retry it blindly. */
export class InstagramUncertain extends Error {
  readonly uncertain = true;
}

export const digest = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');

/** Where uploads are read from, and where temporary public media links are staged. */
export interface MediaStore extends UploadStore {
  stageMedia(data: Uint8Array, contentType: string, ttl?: number): Promise<string>;
  removeMedia(token: string): Promise<boolean>;
}

type GoogleApi = Pick<Google, 'pickImage' | 'pickVideo' | 'pickQuestion' | 'download' | 'form'>;

/** Everything outside this process. Real ones by default; tests replace what they need. */
export interface MediaDeps {
  google: (config: StudioConfig) => GoogleApi;
  facebook: Pick<typeof facebook, 'postLinkToPage' | 'postPhotoToPage' | 'postVideoToPage'>;
  instagram: Pick<typeof instagram, 'createPhotoContainer' | 'createReelFromBytes' | 'createReelContainer'
    | 'containerStatus' | 'publishContainer' | 'permalink' | 'prepareJpeg' | 'mediaStats'>;
  text: {
    imageText: typeof content.imageText; videoText: typeof content.videoText;
    uploadText: typeof content.uploadText; questionText: (config: StudioConfig, question: any, prompt?: string | null) => Promise<string>;
    instagramCaption: (config: StudioConfig, postType: string, text: string, lines: unknown) => Promise<string>;
  };
  news: (config: StudioConfig) => { prepare(posted: string[], prompt?: string | null, selectionPrompt?: string | null): Promise<Json> };
  images: Pick<typeof images, 'thumbnail' | 'validateMedia'>;
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  /** STUDIO_GATEWAY_URL: the public https address that serves /media links. There is no fallback. */
  gatewayUrl: () => string | undefined;
}

export function defaultDeps(env: () => Record<string, string | undefined> = () => process.env): MediaDeps {
  return {
    google: config => new Google(config),
    facebook, instagram, images,
    text: {
      imageText: content.imageText, videoText: content.videoText, uploadText: content.uploadText,
      questionText: (config, question, prompt) => content.questionText(config, question, prompt),
      instagramCaption: (config, postType, text, lines) => instagramCaptionText(config, postType, text, lines),
    },
    news: config => new NewsService(config),
    fetch: (...args) => fetch(...args),
    sleep: ms => new Promise(resolve => setTimeout(resolve, ms)),
    gatewayUrl: () => env().STUDIO_GATEWAY_URL,
  };
}

/** The bytes of a Google Forms question image. Only Google's own addresses are fetched. */
async function googleImage(url: string, request: typeof fetch): Promise<Uint8Array> {
  let parsed: URL | null = null;
  try { parsed = new URL(url); } catch { /* handled below */ }
  if (!parsed || parsed.protocol !== 'https:' || !parsed.hostname || !GOOGLE_HOSTS.some(s => parsed.hostname.endsWith(s)))
    throw new UserError('The question image must come from Google Forms.');
  const response = await request(url, { signal: AbortSignal.timeout(60000) });
  if (!response.ok) throw new Error(`Question image request failed (${response.status}).`);
  return readLimited(response, 20 * 1024 * 1024, 'The question image is too large.');
}

export class MediaService {
  private deps: MediaDeps;

  constructor(readonly config: StudioConfig, private store?: MediaStore, deps: Partial<MediaDeps> = {}) {
    this.deps = { ...defaultDeps(), ...deps };
  }

  private uploadStore(): MediaStore {
    if (!this.store) throw new UserError('Uploads need the studio storage.');
    return this.store;
  }

  async checkUpload(postType: string, uploadId: string): Promise<[Json, string | null]> {
    const [item, data] = await readUpload(this.uploadStore(), uploadId);
    if (item.type !== postType) throw new UserError('The uploaded file does not match the selected post format.');
    await this.deps.images.validateMedia(item, data);
    const preview = postType === 'image' ? await this.deps.images.thumbnail(data) : null;
    if (postType === 'image' && !preview) throw new UserError('This image could not be previewed. Choose a different image.');
    const source = { key: `upload:${uploadId}`, upload_id: uploadId, name: item.name, sha256: item.sha256,
      size: item.size, mime: item.mime, parts: item.parts };
    return [source, preview];
  }

  async prepareUpload(postType: 'image' | 'video', uploadId: string, description: unknown, prompt?: string | null): Promise<Json> {
    const text = validateDescription(description);
    const [source, preview] = await this.checkUpload(postType, uploadId);
    const caption = await this.deps.text.uploadText(this.config, postType, text, prompt);
    return { source: { ...source, description: text }, text: caption, preview };
  }

  /** An upload whose caption was already written and approved (the Telegram bot). */
  async prepareUploadText(postType: string, uploadId: string, text: string, description?: unknown): Promise<Json> {
    const [source, preview] = await this.checkUpload(postType, uploadId);
    source.origin = 'telegram';
    if (description) source.description = validateDescription(description);
    return { source, text, preview };
  }

  /** folderId: the chosen Drive source's folder; empty means the old setting in the config. */
  async prepare(postType: string, posted: string[], options: { prompt?: string | null; selectionPrompt?: string | null; folderId?: string | null } = {}): Promise<Json> {
    const { prompt, selectionPrompt, folderId } = options;
    const c = this.config;
    if (postType === 'news') return this.deps.news(c).prepare(posted, prompt, selectionPrompt);
    const google = this.deps.google(c);
    let data: Uint8Array, source: Json, text: string;
    if (postType === 'question') {
      const item = await google.pickQuestion(new Set(posted), folderId ?? null);
      data = await googleImage(item.question.image, this.deps.fetch);
      source = { key: questionKey(item), form_id: item.form_id, question_id: item.question_id, name: item.form_title,
        question: item.question.text, answers: item.answers,
        url: `https://docs.google.com/forms/d/${item.form_id}/edit` };
      text = await this.deps.text.questionText(c, item, prompt);
    } else {
      const item = postType === 'video' ? await google.pickVideo(new Set(posted), folderId ?? null)
        : await google.pickImage(new Set(posted), folderId ?? null);
      data = await google.download(item.id);
      source = { key: item.id, id: item.id, name: item.name, url: `https://drive.google.com/file/d/${item.id}/view` };
      text = postType === 'video' ? await this.deps.text.videoText(c, item.name ?? '', prompt)
        : await this.deps.text.imageText(c, item.id, item.name ?? '', prompt);
    }
    source.sha256 = digest(data);
    return { source, text, preview: postType === 'video' ? null : await this.deps.images.thumbnail(data) };
  }

  /** A separate Instagram caption made from the shared one and the post type's Instagram lines. */
  instagramCaption(postType: string, text: string, lines: unknown): Promise<string> {
    return this.deps.text.instagramCaption(this.config, postType, text, lines);
  }

  async download(draft: Json): Promise<Uint8Array> {
    const source = draft.source;
    let data: Uint8Array;
    if (draft.type === 'news') {
      if (!publicUrl(source.url)) throw new UserError('The news source URL is invalid. Generate a new draft.');
      data = new TextEncoder().encode(source.url);
    } else if (source.upload_id) {
      const [item, bytes] = await readUpload(this.uploadStore(), source.upload_id);
      if (item.type !== draft.type) throw new UserError('The uploaded file does not match this draft.');
      data = bytes;
    } else if (draft.type === 'question') {
      const google = this.deps.google(this.config);
      const form = await google.form(source.form_id);
      const item = questionsWithImages(form).find(x => x.question_id === source.question_id);
      if (!item || item.question.text !== source.question || JSON.stringify(item.answers) !== JSON.stringify(source.answers))
        throw new UserError('This question changed in Google Forms. Please generate a new draft.');
      data = await googleImage(item.question.image, this.deps.fetch);
    } else {
      data = await this.deps.google(this.config).download(source.id);
    }
    if (digest(data) !== source.sha256)
      throw new UserError('The source media changed after preview. Please generate a new draft.');
    return data;
  }

  publish(draft: Json, data: Uint8Array): Promise<Json> {
    const c = this.config;
    if (draft.type === 'news') return this.deps.facebook.postLinkToPage(c, draft.source.url, draft.text);
    if (draft.type === 'video') return this.deps.facebook.postVideoToPage(c, data, draft.text);
    return this.deps.facebook.postPhotoToPage(c, data, draft.text);
  }

  async videoStatus(videoId: string): Promise<Json> {
    const c = this.config;
    const response = await this.deps.fetch(`https://graph.facebook.com/${c.fbGraphVersion}/${videoId}?fields=id,permalink_url,status`, {
      headers: { Authorization: `Bearer ${c.fbPageAccessToken}` }, signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) throw new Error(`Video status request failed (${response.status}).`);
    return (await response.json()) as Json;
  }

  // Instagram. Photos must come from a public link; Reels are sent as bytes when
  // Meta allows it, otherwise from a temporary link too.
  private async link(data: Uint8Array, contentType: string, ttl: number): Promise<[string, string]> {
    const store = this.store;
    if (!store) throw new UserError('Instagram needs the studio storage to share the media by link.');
    // Check the address before storing anything. There is no fallback address.
    const gateway = this.deps.gatewayUrl();
    if (!gateway || !gateway.startsWith('https://'))
      throw new UserError('Instagram needs STUDIO_GATEWAY_URL (an https:// address) in the server settings, to share media by link.');
    const token = await store.stageMedia(data, contentType, ttl);
    return [token, mediaUrl(gateway, token, contentType)];
  }

  async removeMedia(token: string): Promise<void> {
    try { await this.store?.removeMedia(token); } catch { /* Links expire on their own; removing early is only tidier. */ }
  }

  /**
   * Returns {status: published|processing, container_id, id, url, media_token}.
   * An error before the publish request means nothing was posted; an error during
   * it is thrown as InstagramUncertain.
   */
  async publishInstagram(draft: Json, data: Uint8Array): Promise<Json> {
    const c = this.config;
    const ig = this.deps.instagram;
    const caption: string = draft.instagram_text || draft.text;
    if (draft.type === 'video') {
      let token: string | null = null;
      let container: string;
      try {
        container = await ig.createReelFromBytes(c, caption, data);
      } catch {
        // Byte uploads need "Facebook Login for Business"; fall back to a link.
        const [linkToken, url] = await this.link(data, 'video/mp4', VIDEO_LINK_TTL);
        token = linkToken;
        try {
          container = await ig.createReelContainer(c, caption, url);
        } catch (error) {
          await this.removeMedia(token);
          throw error;
        }
      }
      // Reels take time to process; the service publishes them once FINISHED.
      return { status: 'processing', container_id: container, id: null, url: null, media_token: token };
    }
    const [token, url] = await this.link(await ig.prepareJpeg(data), 'image/jpeg', 3600);
    let container: string;
    let result: Json;
    try {
      container = await ig.createPhotoContainer(c, url, caption);
      let status = await ig.containerStatus(c, container);
      for (let i = 0; i < 10 && status === 'IN_PROGRESS'; i++) {
        await this.deps.sleep(3000);
        status = await ig.containerStatus(c, container);
      }
      if (status !== 'FINISHED') throw new WorkflowError(`Instagram photo was not ready (status ${status}).`);
      result = await this.finishInstagram(container);
    } finally {
      await this.removeMedia(token);
    }
    return { status: 'published', container_id: container, media_token: null, ...result };
  }

  /** Publish a FINISHED container; returns {id, url}. */
  async finishInstagram(containerId: string): Promise<Json> {
    let mediaId: string;
    try {
      mediaId = (await this.deps.instagram.publishContainer(this.config, containerId)) as string;
    } catch (error) {
      throw new InstagramUncertain(error instanceof Error ? error.message : String(error));
    }
    let link: string | null;
    try { link = await this.deps.instagram.permalink(this.config, mediaId); } catch { link = null; } // The post is live; only its link is missing.
    return { id: mediaId, url: link?.startsWith('https://www.instagram.com/') ? link : null };
  }

  instagramStatus(containerId: string): Promise<string> {
    return this.deps.instagram.containerStatus(this.config, containerId);
  }

  instagramStats(mediaId: string): Promise<Json> {
    return this.deps.instagram.mediaStats(this.config, mediaId);
  }
}
