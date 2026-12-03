// Post types: owner-defined kinds of post (e.g. "Arabic video", "Simulator posts"),
// each built on one of the four fixed formats (image, video, question, news) with
// its own caption prompt and Google Drive source. Formats stay in code; a post type
// is configuration. Mirrors studio/post_types.py.
import type { InstagramCaption, Network, PostFormat, PostType, Schedule, State } from '../../../shared/state.js';
import { DEFAULT_PROMPTS } from './prompts.js';
import { sourceList } from './sources.js';
import { UserError, get, isInt, pyLen, pyStr, pyStrip } from './util.js';

export const FORMATS: readonly PostFormat[] = ['image', 'video', 'question', 'news'];
export const TARGETS: readonly Network[] = ['facebook', 'instagram'];
export const POST_TYPE_LIMIT = 30;
export const PROMPT_LIMIT = 8000;
// The post types made from today's setup, one per format, in this order.
export const BUILT_IN: readonly (readonly [PostFormat, string])[] =
  [['image', 'Photo'], ['video', 'Video'], ['question', 'Question'], ['news', 'News']];

export const NAME_ERROR = 'Give the post type a name of 1–100 characters.';
export const DUPLICATE_ERROR = 'Another post type already has this name.';
export const FORMAT_ERROR = 'Choose a format: photo, video, question or news.';
export const PROMPT_ERROR = 'The prompt must contain 1–8,000 characters.';
export const SOURCE_ERROR = 'Choose a source of the same format as this post type.';
export const TARGETS_ERROR = 'Choose Facebook, Instagram, or both.';
export const NEWS_INSTAGRAM_ERROR = 'News posts share a link, which Instagram cannot post. Add Facebook to publish this post.';
export const INSTAGRAM_CAPTION_ERROR = 'The Instagram caption lines must be text of up to 2,000 characters.';
export const INSTAGRAM_LINES_LIMIT = 2000;
export const LIMIT_ERROR = 'A maximum of 30 post types is supported.';
export const MISSING_ERROR = 'This post type no longer exists.';
export const FORMAT_CHANGE_ERROR = 'A post type keeps its format. Add a new post type for another format.';
export const REVISION_ERROR = 'This post type changed in another session. Discard your changes to load the saved version before editing again.';

const ID = /^[A-Za-z0-9_-]{1,100}$/;
export const validPostTypeId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

type PostTypeState = Partial<Pick<State, 'post_types' | 'prompts' | 'prompt_revisions' | 'schedules' | 'sources' | 'connection_settings'>>;

/** A post type as checked from the dashboard: prompt, source_id and targets are null when not given. */
export type ValidPostType = Omit<PostType, 'id' | 'revision'>;

/** Check one post type from the dashboard. */
export function validatePostType(value: unknown): ValidPostType {
  const name = pyStrip(pyStr(get(value, 'name', '')));
  if (!name || pyLen(name) > 100) throw new UserError(NAME_ERROR);
  const format = get(value, 'format', null) as PostFormat;
  if (!FORMATS.includes(format)) throw new UserError(FORMAT_ERROR);
  let prompt = get(value, 'prompt', null);
  if (prompt !== null && prompt !== undefined) {
    if (typeof prompt !== 'string') throw new UserError(PROMPT_ERROR);
    prompt = pyStrip(prompt);
    if (!prompt || pyLen(prompt as string) > PROMPT_LIMIT) throw new UserError(PROMPT_ERROR);
  } else prompt = null;
  let sourceId = get(value, 'source_id', null);
  if (format === 'news' || sourceId === '' || sourceId === undefined) sourceId = null;
  if (sourceId !== null && !validPostTypeId(sourceId)) throw new UserError(SOURCE_ERROR);
  let targets: Network[] | null = null;
  const given = get(value, 'targets', null);
  if (given !== null && given !== undefined) {
    if (!Array.isArray(given) || !given.length || !given.every(t => TARGETS.includes(t as Network))
      || new Set(given).size !== given.length) throw new UserError(TARGETS_ERROR);
    targets = TARGETS.filter(t => given.includes(t));
    if (format === 'news' && targets.includes('instagram') && !targets.includes('facebook'))
      throw new UserError(NEWS_INSTAGRAM_ERROR);
  }
  return { name, format, prompt: prompt as string | null, source_id: sourceId as string | null, targets,
    instagram_caption: validateInstagramCaption(get(value, 'instagram_caption', null)) };
}

/** null (not given or off), or {separate, lines}: extra prompt lines for the Instagram caption. */
export function validateInstagramCaption(value: unknown): InstagramCaption | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'object' || Array.isArray(value)) throw new UserError(INSTAGRAM_CAPTION_ERROR);
  const rawLines = get(value, 'lines', '');
  if (typeof rawLines !== 'string' || pyLen(pyStrip(rawLines)) > INSTAGRAM_LINES_LIMIT)
    throw new UserError(INSTAGRAM_CAPTION_ERROR);
  const separate = get(value, 'separate', false);
  if (typeof separate !== 'boolean') throw new UserError(INSTAGRAM_CAPTION_ERROR);
  const lines = pyStrip(rawLines);
  return separate || lines ? { separate, lines } : null;
}

/** The id of the first Drive source holding this format, or null (news has none). */
export function firstSourceId(state: PostTypeState | null | undefined, format: PostFormat): string | null {
  if (format === 'news') return null;
  return sourceList(state).find(source => source.kind === format)?.id ?? null;
}

/** One post type per format, made from today's saved prompts and sources. */
export function seedPostTypes(state: PostTypeState | null | undefined): PostType[] {
  return BUILT_IN.map(([format, name]) => ({
    id: `type-${format}`, name, format,
    prompt: state?.prompts?.[format] || DEFAULT_PROMPTS[format],
    source_id: firstSourceId(state, format), targets: null,
    revision: state?.prompt_revisions?.[format] ?? 0,
  } as PostType));
}

/** The saved list, or (until one is saved) the four made from today's setup. */
export function postTypeList(state: PostTypeState | null | undefined): PostType[] {
  return Array.isArray(state?.post_types) ? state.post_types : seedPostTypes(state);
}

/** Save the seeded list once, the first time the owner changes post types. */
export function migratePostTypes(state: PostTypeState): PostType[] {
  if (!Array.isArray(state.post_types)) state.post_types = seedPostTypes(state);
  return state.post_types;
}

/** The chosen post type of this format, else the first of that format, else null. */
export function resolvePostType(types: PostType[], format: PostFormat, postTypeId?: string | null): PostType | null {
  const ofFormat = types.filter(type => type.format === format);
  return ofFormat.find(type => type.id === postTypeId) ?? ofFormat[0] ?? null;
}

/**
 * The caption prompt for a post of this format and (optional) post type. Falls
 * back to the format's saved prompt, then the built-in one. The automatic rules
 * (accuracy, question choices and links, date, caption style) are added later.
 */
export function postTypePrompt(state: PostTypeState | null | undefined, format: PostFormat, postTypeId: string | null = null): string {
  return resolvePostType(postTypeList(state), format, postTypeId)?.prompt
    || state?.prompts?.[format] || DEFAULT_PROMPTS[format];
}

/** The schedules that would use this post type (they pick by format until they choose one). */
export function schedulesUsingPostType(state: PostTypeState, postTypeId: string): Schedule[] {
  const types = postTypeList(state);
  return (state.schedules ?? []).filter(schedule =>
    resolvePostType(types, schedule.type, schedule.post_type_id ?? null)?.id === postTypeId);
}

export const inUseError = (schedules: Pick<Schedule, 'name'>[]): string =>
  `This post type is used by: ${schedules.map(s => s.name).join(', ')}. Change or delete those schedules first.`;

export interface PostTypeCommand { id?: string; post_type_id?: string; post_type?: unknown; revision?: unknown }

/** save_post_type: add or change one post type. Returns its id. */
export function savePostType(state: PostTypeState, command: PostTypeCommand): string {
  const given = command.post_type ?? {};
  const value = validatePostType(given);
  const types = migratePostTypes(state);
  const postTypeId = command.post_type_id || command.id;
  if (!validPostTypeId(postTypeId)) throw new UserError(MISSING_ERROR);
  const lower = value.name.toLowerCase();
  if (types.some(type => type.id !== postTypeId && String(type.name).toLowerCase() === lower))
    throw new UserError(DUPLICATE_ERROR);
  if (value.source_id !== null && sourceList(state).find(s => s.id === value.source_id)?.kind !== value.format)
    throw new UserError(SOURCE_ERROR);
  const sourceId = value.source_id ?? firstSourceId(state, value.format);
  const existing = types.find(type => type.id === postTypeId);
  if (existing) {
    if (existing.format !== value.format) throw new UserError(FORMAT_CHANGE_ERROR);
    if (!isInt(command.revision) || command.revision !== (existing.revision ?? 0)) throw new UserError(REVISION_ERROR);
    Object.assign(existing, { name: value.name, prompt: value.prompt ?? existing.prompt, source_id: sourceId,
      revision: (existing.revision ?? 0) + 1 });
    if (Object.hasOwn(given, 'targets')) existing.targets = value.targets;
    if (Object.hasOwn(given, 'instagram_caption')) existing.instagram_caption = value.instagram_caption;
  } else {
    if (command.post_type_id) throw new UserError(MISSING_ERROR);
    if (types.length >= POST_TYPE_LIMIT) throw new UserError(LIMIT_ERROR);
    // A new post type starts with a copy of its format's built-in prompt, so it is never empty.
    types.push({ id: postTypeId, name: value.name, format: value.format,
      prompt: value.prompt ?? DEFAULT_PROMPTS[value.format], source_id: sourceId, targets: value.targets,
      instagram_caption: value.instagram_caption, revision: 0 });
  }
  return postTypeId;
}

/** delete_post_type: refused while a schedule still uses it. */
export function deletePostType(state: PostTypeState, command: { post_type_id?: string }): void {
  const types = migratePostTypes(state);
  const item = types.find(type => type.id === command.post_type_id);
  if (!item) throw new UserError(MISSING_ERROR);
  const users = schedulesUsingPostType(state, item.id);
  if (users.length) throw new UserError(inUseError(users));
  types.splice(types.indexOf(item), 1);
}

/** After save_prompt for a format: keep the first post type of that format in step. */
export function syncFormatPrompt(state: PostTypeState, format: PostFormat, prompt: string): void {
  if (!Array.isArray(state.post_types)) return;
  const type = resolvePostType(state.post_types, format, null);
  if (type) Object.assign(type, { prompt, revision: (type.revision ?? 0) + 1 });
}
