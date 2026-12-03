// Commands shared by dashboard requests and the scheduled check (port of studio/service.py, the
// version with Instagram). Every state change goes through store.change(). A publication is
// reserved before any bytes are sent; an unclear result is never retried on its own.
import type { Env } from '../secrets.js';
import { checkConnection as realCheckConnection } from '../providers/connection.js';
import { CAPTION_LIMIT } from '../providers/instagram.js';
import { nowIso } from '../store.js';
import { captionPrompt, schedulePrompt } from './content.js';
import { RunError, safeError } from './errors.js';
import { instagramLinesPrompt } from './instagram_text.js';
import type { MediaService } from './media.js';
import { captureMissed, findMissed, remember, runId } from './missed.js';
import { openaiModels, saveModel, type ModelsApi } from './models.js';
import {
  deletePostType, postTypeList, postTypePrompt, resolvePostType, savePostType, syncFormatPrompt,
} from './post_types.js';
import {
  POST_TYPE_ERROR, SOURCE_ERROR, TYPES, draftTargets, dueSlot, parseFuture, validateSchedule, validateTargets,
} from './scheduler.js';
import { deleteSource, folderFor, resolveSource, saveSource, sourceList } from './sources.js';
import { validateDescription, validateId } from './uploads.js';
import { UserError, isInt, parseIso, pyLen, pyStr, pyStrip } from './util.js';

type Json = Record<string, any>;

export const POST_TYPES = [...TYPES, 'news'] as const;
export const PROMPT_TYPES = [...POST_TYPES, 'news_selection'] as const;
export const CONNECTION_SETTINGS_ERROR = 'Save the Facebook page access token, the Facebook page ID and the OpenAI API key, '
  + 'then test the connection again.';
export const STATS_WINDOW = 30 * 24 * 3600 * 1000;
export const STATS_EVERY = 3 * 3600 * 1000;
export const IG_UNCERTAIN = ' Check Instagram before taking any further action. This post will not be retried automatically.';

/** The state store the studio needs. FileStore (store.ts) fits; tests use a store in memory. */
export interface StudioStore {
  read(): Promise<{ state: Json }>;
  change<T>(mutate: (state: any) => T | Promise<T>): Promise<T>;
}

/** What the studio uses from MediaService. Tests pass fakes. */
export type StudioMedia = Pick<MediaService, 'config' | 'prepare' | 'prepareUpload' | 'prepareUploadText' | 'checkUpload'
  | 'instagramCaption' | 'download' | 'publish' | 'videoStatus' | 'publishInstagram' | 'finishInstagram'
  | 'instagramStatus' | 'instagramStats' | 'removeMedia'>;

export interface StudioOptions {
  /** The current time. Tests replace it. */
  clock?: () => Date;
  log?: (text: string) => void;
  models?: ModelsApi;
  checkConnection?: typeof realCheckConnection;
  /** The environment the OpenAI model calls read their key from. */
  env?: () => Env;
}

const has = (object: Json, key: string): boolean => Object.hasOwn(object, key);
const errorName = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

export function findDraft(state: Json, draftId: unknown): Json {
  const draft = (state.drafts as Json[]).find(d => d.id === draftId);
  if (!draft) throw new UserError('This draft no longer exists.');
  return draft;
}

/** Refuse what Instagram cannot take. News is a link: Instagram is skipped when Facebook is also chosen, and refused when it is the only network. */
export function checkTargets(draft: Json): void {
  const targets = draftTargets(draft);
  if (!targets.includes('instagram')) return;
  if (draft.type === 'news') {
    if (!targets.includes('facebook'))
      throw new UserError('News posts share a link, which Instagram cannot post. Add Facebook to publish this post.');
  } else if (pyLen(draft.instagram_text || draft.text) > CAPTION_LIMIT) {
    throw new UserError('The caption is too long for Instagram. Keep it to 2,200 characters, or post to Facebook only.');
  }
}

export function editDraft(state: Json, command: Json, check = true): Json {
  const draft = findDraft(state, command.draft_id);
  if (!['draft', 'scheduled', 'failed'].includes(draft.status))
    throw new UserError('This post is already being published or has been published.');
  if (command.revision !== draft.revision) throw new UserError('This draft changed in another session. Refresh before editing.');
  const text = pyStrip(has(command, 'text') ? pyStr(command.text) : draft.text);
  if (!text || pyLen(text) > 12000) throw new UserError('The caption must contain 1–12,000 characters.');
  Object.assign(draft, { text, revision: draft.revision + 1, error: null });
  if (has(command, 'instagram_text')) {
    // A separate Instagram caption; empty or missing means the shared caption is used.
    const value = command.instagram_text;
    const instagramText = typeof value === 'string' ? pyStrip(value) : '';
    if (pyLen(instagramText) > 12000) throw new UserError('The Instagram caption must contain at most 12,000 characters.');
    if (instagramText) draft.instagram_text = instagramText;
    else delete draft.instagram_text;
  }
  if (command.targets != null) draft.targets = validateTargets(command.targets);
  if (check) checkTargets(draft);
  return draft;
}

/** Once any network has the post: resolve its missed run and remember the source. */
export function markPosted(state: Json, item: Json): void {
  for (const missed of (state.missed_runs ?? []) as Json[]) {
    if (missed.draft_id === item.id) Object.assign(missed, { status: item.status, resolved_at: nowIso() });
  }
  const posted: string[] = (state.posted[item.type] ??= []);
  if (!posted.includes(item.source.key)) posted.push(item.source.key);
}

export class Studio {
  private media: StudioMedia | null = null;
  private clock: () => Date;
  private log: (text: string) => void;
  private models: ModelsApi;
  private checkConnection: typeof realCheckConnection;

  constructor(private store: StudioStore, private mediaFactory: () => StudioMedia | Promise<StudioMedia>,
    options: StudioOptions = {}) {
    this.clock = options.clock ?? (() => new Date());
    this.log = options.log ?? ((text: string) => console.log(text));
    this.models = options.models ?? openaiModels(options.env ?? (() => process.env));
    this.checkConnection = options.checkConnection ?? realCheckConnection;
  }

  /** The posting services are created on first use, so saving a prompt needs no credentials. */
  private async getMedia(): Promise<StudioMedia> {
    this.media ??= await this.mediaFactory();
    return this.media;
  }

  async generate(postType: unknown, draftId: string, o: {
    scheduleId?: string | null; uploadId?: string | null; description?: unknown; captionStyle?: unknown;
    targets?: unknown; sourceId?: string | null; postTypeId?: string | null;
  } = {}): Promise<string> {
    if (!(POST_TYPES as readonly unknown[]).includes(postType)) throw new UserError('Unknown post type.');
    const type = postType as (typeof POST_TYPES)[number];
    let targets = o.targets === undefined || o.targets === null ? null : validateTargets(o.targets);
    if (targets) checkTargets({ type, targets, text: '' });
    const { state } = await this.store.read();
    const existing = (state.drafts as Json[]).find(d => d.id === draftId);
    if (existing) return existing.id;
    if ((state.drafts as Json[]).filter(d => ['draft', 'scheduled', 'failed'].includes(d.status)).length >= 30)
      throw new UserError('You have 30 unfinished drafts. Publish or delete some before creating more.');
    const used: string[] = [...(state.posted[type] ?? []), ...(state.drafts as Json[])
      .filter(d => d.type === type && d.status !== 'deleted').map(d => d.source.key)];
    // The post type: the schedule's (or composer's) choice; old schedules use the first of this format.
    const scheduleId = o.scheduleId ?? null;
    const schedule: Json | null = scheduleId ? ((state.schedules ?? []) as Json[]).find(s => s.id === scheduleId) ?? null : null;
    const chosen = schedule ? schedule.post_type_id : o.postTypeId;
    const kind = resolvePostType(postTypeList(state as any), type, chosen);
    // Where it goes: the request's choice, else the post type's default (none means Facebook).
    if (targets === null && kind?.targets?.length) {
      targets = validateTargets(kind.targets);
      checkTargets({ type, targets, text: '' });
    }
    const igCaption = (kind?.instagram_caption ?? {}) as Json;
    // Prompt layers, in order: the post type's prompt, the schedule's own instructions, then this post's caption style.
    let prompt: string | null = postTypePrompt(state as any, type, chosen ?? null);
    if (schedule) prompt = schedulePrompt(type, prompt, schedule.instructions);
    prompt = captionPrompt(type, prompt, o.captionStyle ?? 'default');
    if (targets && targets.length === 1 && targets[0] === 'instagram') {
      // Instagram only: the one caption follows the Instagram lines.
      prompt = instagramLinesPrompt(prompt, type, igCaption.lines);
    }
    let prepared: Json;
    if (o.uploadId) {
      validateId(o.uploadId);
      const description = validateDescription(o.description);
      if (type !== 'image' && type !== 'video') throw new UserError('Choose a photo or video for your upload.');
      prepared = await (await this.getMedia()).prepareUpload(type, o.uploadId, description, prompt);
    } else if (type === 'news') {
      prepared = await (await this.getMedia()).prepare(type, used, { prompt, selectionPrompt: state.prompts?.news_selection });
    } else {
      // The Drive folder: the schedule's (or composer's) source, else the post type's, else the first of this type.
      const chosenSource = (schedule ? schedule.source_id : o.sourceId) || kind?.source_id;
      const folder = folderFor(state as any, type, chosenSource);
      prepared = await (await this.getMedia()).prepare(type, used, { prompt, folderId: folder });
    }
    const draft: Json = { id: draftId, type, status: 'draft', revision: 1, created_at: nowIso(this.clock()),
      schedule_id: scheduleId, post_type_id: kind?.id ?? null, caption_style: o.captionStyle ?? 'default', ...prepared };
    if (targets !== null) draft.targets = targets;
    if (targets && targets.length === 2 && type !== 'news' && igCaption.separate)
      draft.instagram_text = await (await this.getMedia()).instagramCaption(type, draft.text, igCaption.lines);
    return this.store.change((current: Json) => {
      if (!(current.drafts as Json[]).some(d => d.id === draftId)) current.drafts.unshift(draft);
      return draftId;
    });
  }

  /** Save a caption approved in the Telegram bot, then schedule or publish it. */
  async createUploadDraft(command: Json): Promise<string> {
    const postType = command.type, draftId: string = command.id;
    if (postType !== 'image' && postType !== 'video') throw new UserError('Choose a photo or video for your upload.');
    const uploadId = validateId(command.upload_id);
    const text = pyStrip(pyStr(has(command, 'text') ? command.text : ''));
    if (!text || pyLen(text) > 12000) throw new UserError('The caption must contain 1–12,000 characters.');
    if (command.publish && command.scheduled_at) throw new UserError('Choose either to publish now or a publication time.');
    const date = command.scheduled_at ? parseFuture(command.scheduled_at, this.clock()) : null;
    const targets = command.targets != null ? validateTargets(command.targets) : null;
    if (targets?.length) checkTargets({ type: postType, targets, text });
    const { state } = await this.store.read();
    if (!(state.drafts as Json[]).some(d => d.id === draftId)) {
      if ((state.drafts as Json[]).filter(d => ['draft', 'scheduled', 'failed'].includes(d.status)).length >= 30)
        throw new UserError('You have 30 unfinished drafts. Publish or delete some before creating more.');
      const prepared = await (await this.getMedia()).prepareUploadText(postType, uploadId, text, command.description);
      const draft: Json = { id: draftId, type: postType, status: date ? 'scheduled' : 'draft', revision: 1,
        created_at: nowIso(this.clock()), schedule_id: null, caption_style: 'default', scheduled_at: date, ...prepared };
      if (targets?.length) draft.targets = targets;
      await this.store.change((current: Json) => {
        if (!(current.drafts as Json[]).some(d => d.id === draftId)) current.drafts.unshift(draft);
      });
    }
    if (command.publish) await this.publish({ id: `publish-${draftId}`, draft_id: draftId, revision: 1 });
    return draftId;
  }

  /** Swap a draft's photo or video for an upload, saving the caption sent with it. */
  async replaceMedia(command: Json): Promise<string> {
    const postType = command.type;
    if (postType !== 'image' && postType !== 'video') throw new UserError('Choose a photo or video for your upload.');
    const uploadId = validateId(command.upload_id);
    const { state } = await this.store.read();
    if (findDraft(state, command.draft_id).type === 'news')
      throw new UserError('News posts share the original link, so their media cannot be replaced.');
    const [source, preview] = await (await this.getMedia()).checkUpload(postType, uploadId);
    return this.store.change((current: Json) => {
      const draft = editDraft(current, command);
      if (draft.type === 'news') throw new UserError('News posts share the original link, so their media cannot be replaced.');
      Object.assign(draft, { type: postType, source, preview });
      if (draft.status === 'failed') draft.status = 'draft';
      return draft.id;
    });
  }

  async publish(command: Json): Promise<string> {
    const draft: Json = await this.store.change((state: Json) => {
      const item = editDraft(state, command);
      Object.assign(item, { status: 'preparing', scheduled_at: null, attempt_id: command.id });
      return structuredClone(item);
    });
    const media = await this.getMedia();
    // Download and verify before entering the potentially ambiguous API phase.
    let data: Uint8Array;
    try {
      data = await media.download(draft);
    } catch (error) {
      await this.store.change((state: Json) => Object.assign(findDraft(state, draft.id), {
        status: 'failed',
        error: 'Could not verify the source media. Check the original file and generate a fresh draft if it changed.' }));
      throw error;
    }
    await this.store.change((state: Json) => { findDraft(state, draft.id).status = 'publishing'; });
    const targets = draftTargets(draft);
    if (targets.includes('facebook')) await this.publishFacebook(media, draft, data, targets.includes('instagram'));
    if (targets.includes('instagram')) {
      // Facebook's result is already saved; an Instagram problem never undoes it.
      await this.publishInstagram(media, draft, data, !targets.includes('facebook'));
    }
    if (draft.type === 'video') {
      await this.refreshVideos();
      await this.refreshInstagram();
    }
    return draft.id;
  }

  private async publishFacebook(media: StudioMedia, draft: Json, data: Uint8Array, instagramNext: boolean): Promise<void> {
    let result: Json;
    try {
      result = await media.publish(draft, data);
      if (!result.id) throw new Error('Facebook did not return a post ID.');
    } catch (error) {
      const extra = instagramNext ? { instagram: { status: 'skipped', reason: 'facebook_uncertain' } } : {};
      await this.store.change((state: Json) => Object.assign(findDraft(state, draft.id), {
        status: 'uncertain',
        error: 'Facebook did not return a confirmed result. Check the Facebook page before taking any further action. This post will not be retried automatically.',
        ...extra }));
      throw error;
    }
    // Include the receipt in the log even if the state API later fails.
    this.log(`Facebook receipt for draft ${draft.id}: ${JSON.stringify(result)}`);
    const url = `https://www.facebook.com/${String(result.post_id || result.id)}`;
    await this.store.change((state: Json) => {
      const item = findDraft(state, draft.id);
      Object.assign(item, { status: item.type === 'video' ? 'processing' : 'published', published_at: nowIso(this.clock()),
        facebook_id: String(result.id), facebook_url: url });
      markPosted(state, item);
    });
  }

  private async publishInstagram(media: StudioMedia, draft: Json, data: Uint8Array, alone: boolean): Promise<void> {
    let failure: unknown = null;
    let result: Json;
    if (draft.type === 'news') {
      result = { status: 'skipped', reason: 'link' };
    } else {
      try {
        result = await media.publishInstagram(draft, data);
      } catch (error) {
        failure = error;
        const uncertain = (error as Json)?.uncertain === true;
        result = { status: uncertain ? 'uncertain' : 'failed', error: safeError(error) + (uncertain ? IG_UNCERTAIN : '') };
      }
    }
    this.log(`Instagram result for draft ${draft.id}: ${result.status} ${result.id || ''}`);
    const record: Json = {};
    for (const key of ['status', 'container_id', 'id', 'url', 'error', 'reason']) record[key] = result[key] ?? null;
    if (result.media_token) record.media_token = result.media_token;
    await this.store.change((state: Json) => {
      const item = findDraft(state, draft.id);
      item.instagram = record;
      if (!alone) return; // Facebook already set the post's status; this is only a warning.
      if (record.status === 'published' || record.status === 'processing') {
        Object.assign(item, { status: record.status, published_at: nowIso(this.clock()) });
        markPosted(state, item);
      } else {
        Object.assign(item, { status: record.status, error: record.error });
      }
    });
    if (alone && failure !== null) throw failure;
  }

  /** Publish Reels Instagram has finished processing. Checked on every run. */
  async refreshInstagram(): Promise<void> {
    const { state } = await this.store.read();
    for (const draft of (state.drafts as Json[]).filter(d => d.instagram?.status === 'processing')) {
      const record = draft.instagram;
      const media = await this.getMedia();
      let status: string;
      try {
        status = await media.instagramStatus(record.container_id);
      } catch {
        continue; // A later run checks again.
      }
      if (status === 'IN_PROGRESS') continue;
      let update: Json;
      if (status === 'FINISHED') {
        const claimed = await this.store.change((current: Json) => {
          const item = findDraft(current, draft.id);
          if (item.instagram?.status !== 'processing') return false;
          item.instagram.status = 'publishing'; // Stays so if the result is lost: never retried.
          return true;
        });
        if (!claimed) continue;
        try {
          update = { status: 'published', error: null, ...(await media.finishInstagram(record.container_id)) };
        } catch (error) {
          update = { status: 'uncertain', error: safeError(error) + IG_UNCERTAIN };
        }
      } else {
        update = { status: 'uncertain', error: `Instagram reported the Reel as ${status.toLowerCase()} instead of ready to publish.${IG_UNCERTAIN}` };
      }
      if (record.media_token) await media.removeMedia(record.media_token);
      await this.store.change((current: Json) => {
        const item = findDraft(current, draft.id);
        Object.assign(item.instagram, update);
        delete item.instagram.media_token;
        if (!draftTargets(item).includes('facebook')) {
          item.status = update.status;
          if (update.status === 'uncertain') item.error = update.error;
        }
      });
    }
  }

  /** Save likes, comments and insights for Instagram posts of the last 30 days. Never throws: a stats problem must not stop publishing. */
  async refreshInstagramStats(force = false, now: Date = this.clock()): Promise<void> {
    try {
      const { state } = await this.store.read();
      for (const draft of state.drafts as Json[]) {
        const record = draft.instagram ?? {};
        if (record.status !== 'published' || !record.id) continue;
        const published = parseIso(draft.published_at);
        if (!published) continue;
        if (+now - +published.date > STATS_WINDOW) continue;
        const old = record.stats ?? {};
        const fetched = old.fetched_at ? parseIso(old.fetched_at) : null;
        if (!force && fetched && +now - +fetched.date < STATS_EVERY) continue;
        let stats: Json;
        try {
          stats = { ...(await (await this.getMedia()).instagramStats(record.id)) };
        } catch (error) {
          const partial = (error as Json)?.partial;
          if (!partial) {
            this.log(`Instagram stats for draft ${draft.id} failed (${errorName(error)}).`);
            continue;
          }
          stats = { ...partial, missing_permission: true };
        }
        stats.fetched_at = nowIso(now);
        await this.store.change((current: Json) => {
          const item = (current.drafts as Json[]).find(d => d.id === draft.id);
          if (item?.instagram) item.instagram.stats = stats;
        });
      }
    } catch (error) {
      this.log(`Instagram stats skipped (${errorName(error)}).`);
    }
  }

  async refreshVideos(): Promise<void> {
    const { state } = await this.store.read();
    for (const draft of (state.drafts as Json[]).filter(d => d.status === 'processing' && d.facebook_id)) {
      try {
        const result = await (await this.getMedia()).videoStatus(draft.facebook_id);
        const status = result.status ?? {};
        const published = status.publishing_phase?.publish_status === 'published';
        const failed = status.video_status === 'error';
        await this.store.change((current: Json) => {
          const item = findDraft(current, draft.id);
          if (published) item.status = 'published';
          else if (failed) Object.assign(item, { status: 'uncertain',
            error: 'Facebook reported a video processing error. Inspect the Facebook video before retrying.' });
          if (result.permalink_url) {
            const link: string = result.permalink_url;
            item.facebook_url = link.startsWith('https://www.facebook.com/') ? link : `https://www.facebook.com/${link.replace(/^\/+/, '')}`;
          }
        });
      } catch {
        // The upload receipt is already saved. A later check asks again.
      }
    }
  }

  async execute(command: Json): Promise<unknown> {
    const action = command.action;
    if (action === 'refresh_models') {
      const catalog = await this.models.fetch();
      await this.store.change((state: Json) => { state.model_catalog = catalog; });
      return null;
    }
    if (action === 'test_openai') {
      const result = await this.models.test();
      await this.store.change((state: Json) => { state.openai_test = result; });
      return null;
    }
    if (action === 'save_model') {
      await saveModel(this.store, command, this.models);
      return null;
    }
    if (action === 'run_due') {
      // The same eligibility checks and reservations as the scheduled check.
      // The request receipt tracks completion; posting results stay on drafts.
      await this.tick();
      return null;
    }
    if (action === 'recover_missed') return this.recoverMissed(command);
    if (action === 'save_prompt') {
      const { type: kind, prompt } = command;
      if (!(PROMPT_TYPES as readonly unknown[]).includes(kind)) throw new UserError('Unknown post type.');
      if (typeof prompt !== 'string' || pyLen(pyStrip(prompt)) < 1 || pyLen(pyStrip(prompt)) > 8000)
        throw new UserError('The prompt must contain 1–8,000 characters.');
      await this.store.change((state: Json) => {
        const revisions: Json = (state.prompt_revisions ??= {});
        if (!isInt(command.revision) || command.revision !== (revisions[kind] ?? 0))
          throw new UserError('This prompt changed in another session. Discard your changes to load the saved prompt before editing again.');
        (state.prompts ??= {})[kind] = pyStrip(prompt);
        revisions[kind] = (revisions[kind] ?? 0) + 1;
        if ((POST_TYPES as readonly unknown[]).includes(kind)) syncFormatPrompt(state as any, kind, pyStrip(prompt));
      });
      return null;
    }
    if (action === 'generate') {
      return this.generate(command.type, command.id, {
        scheduleId: command.schedule_id, captionStyle: has(command, 'caption_style') ? command.caption_style : 'default',
        targets: command.targets, sourceId: command.source_id, postTypeId: command.post_type_id });
    }
    if (action === 'generate_upload') {
      validateId(command.upload_id);
      return this.generate(command.type, command.id, {
        uploadId: command.upload_id, description: command.description,
        captionStyle: has(command, 'caption_style') ? command.caption_style : 'default',
        targets: command.targets, postTypeId: command.post_type_id });
    }
    if (action === 'create_upload_draft') return this.createUploadDraft(command);
    if (action === 'replace_media') return this.replaceMedia(command);
    if (action === 'publish') return this.publish(command);
    if (action === 'save_draft' || action === 'schedule_draft' || action === 'cancel_draft') {
      const date = action === 'schedule_draft' ? parseFuture(command.scheduled_at, this.clock()) : null;
      return this.store.change((state: Json) => {
        const draft = editDraft(state, command, action !== 'cancel_draft');
        if (action === 'schedule_draft') Object.assign(draft, { status: 'scheduled', scheduled_at: date });
        else if (action === 'cancel_draft' || draft.status === 'failed') Object.assign(draft, { status: 'draft', scheduled_at: null });
        return draft.id;
      });
    }
    if (action === 'delete_draft') {
      await this.store.change((state: Json) => {
        Object.assign(editDraft(state, command, false), { status: 'deleted', preview: null, scheduled_at: null });
      });
      return null;
    }
    if (action === 'save_schedule') return this.saveSchedule(command);
    if (action === 'save_source') return this.store.change((state: Json) => saveSource(state as any, command));
    if (action === 'save_post_type') return this.store.change((state: Json) => savePostType(state as any, command));
    if (action === 'delete_post_type') {
      await this.store.change((state: Json) => deletePostType(state as any, command));
      return null;
    }
    if (action === 'delete_source') {
      await this.store.change((state: Json) => deleteSource(state as any, command));
      return null;
    }
    if (action === 'toggle_schedule' || action === 'delete_schedule') {
      await this.store.change(async (state: Json) => {
        const item = (state.schedules as Json[]).find(s => s.id === command.schedule_id);
        if (!item) throw new UserError('This schedule no longer exists.');
        await captureMissed(state as any, this.clock(), { onlySchedule: item as any, retiring: true });
        if (action === 'delete_schedule') state.schedules.splice(state.schedules.indexOf(item), 1);
        else Object.assign(item, { enabled: Boolean(command.enabled), starts_at: nowIso(this.clock()) });
      });
      return null;
    }
    if (action === 'check_connection') {
      let config;
      try {
        config = (await this.getMedia()).config;
        if (!config) throw new Error('No settings.');
      } catch {
        throw new UserError(CONNECTION_SETTINGS_ERROR);
      }
      const result = await this.checkConnection(config);
      await this.store.change((state: Json) => { state.connection_check = result; });
      return null;
    }
    if (action === 'refresh') {
      await this.store.change((state: Json) => captureMissed(state as any, this.clock()));
      await this.refreshVideos();
      await this.refreshInstagram();
      return null;
    }
    if (action === 'refresh_stats') {
      await this.refreshInstagramStats(true);
      return null;
    }
    throw new UserError('Unknown command.');
  }

  private async recoverMissed(command: Json): Promise<string> {
    await this.store.change((state: Json) => captureMissed(state as any, this.clock()));
    const { state } = await this.store.read();
    const missed: Json | undefined = command.missed_id
      ? (() => { try { return findMissed(state as any, command.missed_id) as Json; } catch { return undefined; } })()
      : ((state.missed_runs ?? []) as Json[]).find(r => r.schedule_id === command.schedule_id && r.slot === command.slot);
    if (!missed) throw new UserError('This missed run is not available. Refresh Activity and try again.');
    const draftId: string = missed.draft_id || missed.id;
    const draft = (state.drafts as Json[]).find(d => d.id === draftId);
    if (draft && ['preparing', 'publishing', 'uncertain', 'deleted'].includes(draft.status))
      throw new UserError('Review the existing post in Activity before recovering this run.');
    if (!draft) await this.generate(missed.type, draftId, { scheduleId: missed.schedule_id });
    await this.store.change((current: Json) => {
      const item = findMissed(current as any, missed.id) as Json;
      const recovered = findDraft(current, draftId);
      Object.assign(item, { status: recovered.status, draft_id: draftId });
      recovered.missed_run_id = missed.id;
    });
    return draftId;
  }

  private async saveSchedule(command: Json): Promise<string> {
    const value: Json = validateSchedule(command.schedule ?? {});
    return this.store.change(async (state: Json) => {
      const scheduleId: string = command.schedule_id || command.id;
      const existing: Json | undefined = (state.schedules as Json[]).find(s => s.id === scheduleId);
      if (value.source_id && (resolveSource(sourceList(state as any), value.type, value.source_id)?.id) !== value.source_id)
        throw new UserError(SOURCE_ERROR);
      // The chosen post type must exist and make posts of the schedule's format.
      if (value.post_type_id && (postTypeList(state as any).find(t => t.id === value.post_type_id)?.format) !== value.type)
        throw new UserError(POST_TYPE_ERROR);
      if (existing) {
        await captureMissed(state as any, this.clock(), { onlySchedule: existing as any, retiring: true });
        // An edit that changes the format without choosing a post type (the Telegram bot)
        // goes back to the first post type of the new format.
        if (!has(value, 'post_type_id') && value.type !== existing.type) delete existing.post_type_id;
        // Edits that do not send the field (e.g. from the Telegram bot) keep the saved instructions.
        const keep = has(command.schedule ?? {}, 'instructions') ? {} : { instructions: existing.instructions ?? '' };
        Object.assign(existing, value, { starts_at: nowIso(this.clock()) }, keep);
      } else {
        if (state.schedules.length >= 12) throw new UserError('A maximum of 12 recurring schedules is supported.');
        state.schedules.push({ id: scheduleId, created_at: nowIso(this.clock()), starts_at: nowIso(this.clock()), ...value });
      }
      return scheduleId;
    });
  }

  /** Run one command. Its id is saved first, so the same id never runs twice. Failures are saved as safe text. */
  async command(command: Json): Promise<unknown> {
    this.media = null; // Saved keys and the saved model are read again for every command.
    const requestId = command.id ?? '';
    if (typeof requestId !== 'string' || pyLen(requestId) < 8 || pyLen(requestId) > 150)
      throw new UserError('A unique request ID is required.');
    const claimed = await this.store.change((state: Json) => {
      if ((state.operations as Json[]).some(op => op.id === requestId)) return false;
      state.operations.unshift({ id: requestId, action: command.action ?? null, status: 'running', created_at: nowIso(this.clock()) });
      state.operations = state.operations.slice(0, 150);
      return true;
    });
    if (!claimed) return undefined;
    const finish = (state: Json, status: string, extra: Json): void => {
      const operation = (state.operations as Json[]).find(op => op.id === requestId);
      if (operation) Object.assign(operation, { status, finished_at: nowIso(this.clock()), ...extra });
    };
    try {
      const result = (await this.execute(command)) ?? null;
      await this.store.change((state: Json) => finish(state, 'complete', { result }));
      return result;
    } catch (error) {
      // Avoid saving raw provider responses or addresses that contain credentials.
      const message = safeError(error);
      await this.store.change((state: Json) => finish(state, 'failed', { error: message }));
      this.log(`Operation failed (${errorName(error)}). Provider response omitted to protect credentials.`);
      throw new RunError(message);
    }
  }

  /** The scheduled check: refresh statuses, publish what is due, make due schedules' posts. */
  async tick(now: Date = this.clock()): Promise<void> {
    this.media = null; // Read the saved keys again for every run.
    await this.store.change((s: Json) => { (s.scheduler ??= {}).last_started_at = nowIso(now); });
    await this.store.change((s: Json) => captureMissed(s as any, now));
    await this.refreshVideos();
    await this.refreshInstagram();
    await this.refreshInstagramStats(false, now);
    const { state } = await this.store.read();
    for (const item of state.drafts as Json[]) {
      const at = item.status === 'scheduled' ? parseIso(item.scheduled_at) : null;
      if (!at || at.date > now) continue;
      try {
        await this.command({ id: `scheduled-${item.id}-${item.revision}`, action: 'publish', draft_id: item.id, revision: item.revision });
      } catch (error) {
        if (error instanceof RunError) continue;
        throw error;
      }
    }
    for (const listed of state.schedules as Json[]) {
      const slot = dueSlot(listed as any, now);
      if (!slot) continue;
      const draftId = await runId(listed.id, slot);
      const reserved: Json | false = await this.store.change((current: Json) => {
        const latest = (current.schedules as Json[]).find(s => s.id === listed.id);
        if (!latest || dueSlot(latest as any, now) !== slot) return false;
        Object.assign(latest, { last_slot: slot, last_run: nowIso(now), last_draft_id: draftId,
          last_status: 'running', last_error: null });
        return structuredClone(latest);
      });
      if (!reserved) continue;
      const schedule = reserved;
      const finishRun = async (current: Json, error: string | null = null): Promise<void> => {
        const draft = (current.drafts as Json[]).find(d => d.id === draftId);
        if (error && !draft) {
          const failed = await remember(current as any, schedule as any, slot, now);
          Object.assign(failed, { status: 'failed', error });
        }
        const latest = (current.schedules as Json[]).find(s => s.id === schedule.id);
        if (!latest || latest.last_slot !== slot) return;
        Object.assign(latest, { last_status: draft ? draft.status : 'failed', last_error: error });
      };
      try {
        const generate: Json = { id: draftId, action: 'generate', type: schedule.type, schedule_id: schedule.id };
        if (schedule.targets?.length) generate.targets = schedule.targets;
        await this.command(generate);
        if (schedule.mode === 'publish')
          await this.command({ id: `publish-${draftId}`, action: 'publish', draft_id: draftId, revision: 1 });
      } catch (error) {
        if (!(error instanceof RunError)) throw error;
        await this.store.change((current: Json) => finishRun(current, error.message));
        continue;
      }
      await this.store.change((current: Json) => finishRun(current));
    }
    await this.store.change((s: Json) => { (s.scheduler ??= {}).last_finished_at = nowIso(this.clock()); });
  }
}
