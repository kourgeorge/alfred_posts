// Dashboard commands (POST /api/commands) and the checks every command must pass.
// A copy of validateCommand in gateway/core.js; the messages are the same.
import type { Network, PostFormat, PromptType, SourceKind } from './state.js';

export const ACTIONS = [
  'generate', 'generate_upload', 'create_upload_draft', 'replace_media', 'publish', 'save_draft',
  'schedule_draft', 'cancel_draft', 'delete_draft', 'save_schedule', 'toggle_schedule', 'delete_schedule',
  'refresh', 'save_prompt', 'refresh_models', 'save_model', 'run_due', 'recover_missed',
  'save_source', 'delete_source', 'save_post_type', 'delete_post_type', 'check_connection',
  'test_openai', 'refresh_stats',
] as const;
export type Action = (typeof ACTIONS)[number];

export const UPLOAD_ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const UPLOAD_ID_PATTERN = new RegExp(`^${UPLOAD_ID}$`);
export const NETWORKS: readonly Network[] = ['facebook', 'instagram'];
export const SOURCE_KINDS: readonly SourceKind[] = ['image', 'video', 'question'];
export const PROMPT_TYPES: readonly PromptType[] = ['image', 'video', 'question', 'news', 'news_selection'];

/** Thrown for a command that is not allowed. `status` is the HTTP status to answer with. */
export class CommandError extends Error {
  status = 400;
}

/** Fields every command has, plus the ones that make the runner report back to Telegram. */
export interface CommandBase {
  id: string;
  action: Action;
  notify_chat_id?: string;
  notify_language?: 'en' | 'he';
}

/**
 * A command as sent by the browser or the Telegram bot. Only the fields that the checks
 * look at are typed; everything else a command may carry is allowed through (`[more]`).
 */
export interface Command extends CommandBase {
  type?: PostFormat | PromptType;
  upload_id?: string;
  description?: string;
  text?: string;
  draft_id?: string;
  revision?: number;
  scheduled_at?: string;
  publish?: boolean;
  targets?: Network[];
  prompt?: string;
  model?: string;
  source_id?: string | null;
  post_type_id?: string | null;
  source?: { name: string; link: string; kind: SourceKind };
  post_type?: {
    name: string; format: PostFormat; prompt?: string | null; source_id?: string | null; targets?: Network[] | null;
  };
  schedule?: { source_id?: string | null; post_type_id?: string | null; targets?: Network[] };
  [more: string]: unknown;
}

const actionSet: ReadonlySet<string> = new Set(ACTIONS);
const isText = (value: unknown): value is string => typeof value === 'string';
const sourceId = (value: unknown) => isText(value) && /^[A-Za-z0-9_-]{1,100}$/.test(value);
// A missing, null or empty source_id means "the first source of this post type".
const optionalSourceId = (value: unknown) => value === undefined || value === null || value === '' || sourceId(value);
const mediaType = (value: unknown) => value === 'image' || value === 'video';
const uploadId = (value: unknown) => isText(value) && UPLOAD_ID_PATTERN.test(value);
const isInt = (value: unknown): value is number => Number.isInteger(value);
const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;

export function validTargets(value: unknown): value is Network[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= NETWORKS.length
    && value.every(item => NETWORKS.includes(item)) && new Set(value).size === value.length;
}

function fail(message: string): never {
  throw new CommandError(message);
}

/** Returns the command when it is allowed; throws a CommandError (status 400) when it is not. */
export function validateCommand(input: unknown): Command {
  if (!isRecord(input) || !isText(input.action) || !actionSet.has(input.action)
    || !isText(input.id) || !/^[\w-]{1,100}$/.test(input.id))
    return fail('Invalid studio command.');
  const command = input as Command;
  const { action } = command;
  if (action === 'generate_upload' && (!mediaType(command.type) || !uploadId(command.upload_id)
    || !isText(command.description) || !command.description.trim() || command.description.trim().length > 2000))
    fail('Choose an uploaded photo or video and add a description of 1–2,000 characters.');
  if (action === 'create_upload_draft' && (!mediaType(command.type) || !uploadId(command.upload_id)
    || !isText(command.text) || !command.text.trim() || command.text.length > 12000
    || (command.description !== undefined && (!isText(command.description) || command.description.length > 2000))
    || (command.scheduled_at !== undefined && (!isText(command.scheduled_at) || command.scheduled_at.length > 40))
    || (command.publish !== undefined && typeof command.publish !== 'boolean')
    || (command.publish && command.scheduled_at)))
    fail('Invalid post from the Telegram bot.');
  if (action === 'replace_media' && (!mediaType(command.type) || !uploadId(command.upload_id)
    || !isText(command.draft_id) || command.draft_id.length > 150
    || !isInt(command.revision) || !isText(command.text) || command.text.length > 12000))
    fail('Choose an uploaded photo or video for this draft.');
  // Commands approved in the Telegram bot report back to that chat when they finish.
  if (command.notify_chat_id !== undefined && (!isText(command.notify_chat_id) || !/^-?\d{1,20}$/.test(command.notify_chat_id)))
    fail('Invalid studio command.');
  if (command.notify_language !== undefined && !['en', 'he'].includes(command.notify_language))
    fail('Invalid studio command.');
  if (action === 'save_prompt' && (!PROMPT_TYPES.includes(command.type as PromptType)
    || !isText(command.prompt) || !command.prompt.trim() || command.prompt.length > 8000
    || !isInt(command.revision) || command.revision < 0))
    fail('Choose a post format and enter a prompt of 1–8,000 characters.');
  // Which networks a post goes to. Missing means ["facebook"], as before.
  if (['save_draft', 'schedule_draft', 'publish', 'create_upload_draft'].includes(action)
    && command.targets !== undefined && !validTargets(command.targets))
    fail('Choose Facebook, Instagram, or both.');
  const schedule = isRecord(command.schedule) ? command.schedule : undefined;
  if (action === 'save_schedule' && schedule && schedule.targets !== undefined && !validTargets(schedule.targets))
    fail('Choose Facebook, Instagram, or both.');
  // Named Google Drive sources (the link itself is checked when the source is saved).
  const source = command.source;
  if (action === 'save_source' && (!isRecord(source) || !isText(source.name) || !source.name.trim()
    || source.name.length > 400 || !isText(source.link) || source.link.length > 500
    || !SOURCE_KINDS.includes(source.kind as SourceKind) || !optionalSourceId(command.source_id)))
    fail('Give the source a name, a Google Drive folder link and a post format.');
  if (action === 'delete_source' && !sourceId(command.source_id))
    fail('Choose a source to delete.');
  // Post types (names, sources and duplicates are checked when the post type is saved).
  const postType = command.post_type;
  if (action === 'save_post_type' && (!isRecord(postType) || Array.isArray(postType)
    || !isText(postType.name) || !postType.name.trim() || postType.name.length > 400
    || !['image', 'video', 'question', 'news'].includes(postType.format)
    || (postType.prompt !== undefined && postType.prompt !== null
      && (!isText(postType.prompt) || !postType.prompt.trim() || postType.prompt.length > 8000))
    || !optionalSourceId(postType.source_id)
    || (postType.targets !== undefined && postType.targets !== null && !validTargets(postType.targets))
    || !optionalSourceId(command.post_type_id)
    || (command.revision !== undefined && (!isInt(command.revision) || command.revision < 0))))
    fail('Give the post type a name, a format and a prompt of up to 8,000 characters.');
  if (action === 'delete_post_type' && !sourceId(command.post_type_id))
    fail('Choose a post type to delete.');
  if ((action === 'generate' && !optionalSourceId(command.source_id))
    || (action === 'save_schedule' && schedule && !optionalSourceId(schedule.source_id)))
    fail('Choose a source for this post format.');
  // The post type a schedule or a new post uses (missing or null: the first of its format).
  if ((['generate', 'generate_upload'].includes(action) && !optionalSourceId(command.post_type_id))
    || (action === 'save_schedule' && schedule && !optionalSourceId(schedule.post_type_id)))
    fail('Choose a post type.');
  if (action === 'save_model' && (!isText(command.model) || !/^[a-zA-Z0-9._-]{1,150}$/.test(command.model)
    || !isInt(command.revision) || command.revision < 0))
    fail('Invalid model setting.');
  return command;
}
