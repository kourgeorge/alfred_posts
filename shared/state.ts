// The shape of data/state.json (docs/research/ts-rewrite-plan.md, section 2).
// Keys stay snake_case because the file is shared with the Python studio.

export type PostFormat = 'image' | 'video' | 'question' | 'news';
export type SourceKind = 'image' | 'video' | 'question';
export type PromptType = PostFormat | 'news_selection';
export type Network = 'facebook' | 'instagram';
export type ScheduleMode = 'draft' | 'publish';

/** ISO time such as 2026-10-06T10:22:01.123456+00:00. */
export type IsoTime = string;

export interface InstagramStats {
  like_count?: number;
  comments_count?: number;
  reach?: number;
  views?: number;
  saved?: number;
  shares?: number;
  fetched_at?: IsoTime;
  missing_permission?: boolean;
}

export interface InstagramResult {
  status?: string;
  container_id?: string | null;
  id?: string | null;
  url?: string | null;
  error?: string | null;
  reason?: string | null;
  media_token?: string | null;
  stats?: InstagramStats;
}

export interface DriveSource {
  id: string; name: string; url?: string; sha256: string;
}
export interface QuestionSource {
  form_id: string; question_id: string; name: string; question: string; answers: unknown;
  url?: string; sha256: string;
}
export interface UploadSource {
  upload_id: string; name: string; sha256: string; size: number; mime: string; parts: number;
  description?: string; origin?: string;
}
export interface NewsSource {
  name: string; url: string; sha256: string; publisher: string; region: string;
  source_date: string; retrieved_at: IsoTime; image_url: string; image_description: string;
  media_kind: string;
}
/** `key` is the "already used" key; the rest depends on the kind of source. */
export type DraftSource = { key?: string } & Partial<DriveSource & QuestionSource & UploadSource & NewsSource>;

export interface Draft {
  id: string;
  type: PostFormat;
  status: string;
  revision: number;
  created_at: IsoTime;
  schedule_id?: string | null;
  post_type_id?: string | null;
  caption_style?: string | null;
  source: DraftSource;
  text: string;
  instagram_text?: string | null;
  preview: string | null;
  has_preview?: boolean;
  targets?: Network[];
  scheduled_at?: IsoTime | null;
  attempt_id?: string | null;
  error?: string | null;
  published_at?: IsoTime | null;
  facebook_id?: string | null;
  facebook_url?: string | null;
  missed_run_id?: string | null;
  instagram?: InstagramResult;
}

export interface Schedule {
  id: string;
  created_at: IsoTime;
  starts_at?: IsoTime;
  name: string;
  type: PostFormat;
  mode: ScheduleMode;
  timezone: string;
  time: string;
  days: number[];
  enabled: boolean;
  instructions?: string;
  source_id?: string | null;
  post_type_id?: string | null;
  targets?: Network[] | null;
  last_slot?: string | null;
  last_run?: IsoTime | null;
  last_draft_id?: string | null;
  last_status?: string | null;
  last_error?: string | null;
  last_missed_slot?: string | null;
  last_missed_at?: IsoTime | null;
}

export type OperationStatus = 'running' | 'complete' | 'failed';
export interface Operation {
  id: string;
  action: string;
  status: OperationStatus;
  created_at: IsoTime;
  finished_at?: IsoTime | null;
  result?: unknown;
  error?: string | null;
  schedule_id?: string;
  slot?: string;
}

export interface MissedRun {
  id: string;
  schedule_id: string;
  slot: string;
  name: string;
  type: PostFormat;
  mode: ScheduleMode;
  timezone: string;
  scheduled_at: IsoTime;
  created_at: IsoTime;
  status: string;
  error?: string;
  draft_id?: string;
  resolved_at?: IsoTime;
}

export interface Source {
  id: string; name: string; kind: SourceKind; folder_id: string; link: string;
}

export interface InstagramCaption {
  separate: boolean;
  lines: unknown;
}
export interface PostType {
  id: string;
  name: string;
  format: PostFormat;
  prompt: string | null;
  source_id: string | null;
  targets: Network[] | null;
  instagram_caption: InstagramCaption | null;
  revision: number;
}

export interface ConnectionCheckItem {
  network: string; id: string; ok: boolean; permission?: string; optional?: boolean;
  [more: string]: unknown;
}

export interface State {
  version: number;
  updated_at: IsoTime;
  drafts: Draft[];
  schedules: Schedule[];
  operations: Operation[];
  missed_runs?: MissedRun[];
  posted: Record<PostFormat, string[]>;
  prompts?: Partial<Record<PromptType, string>>;
  prompt_revisions?: Partial<Record<PromptType, number>>;
  sources?: Source[];
  post_types?: PostType[];
  ai_settings?: { model: string; revision: number };
  model_catalog?: { ids: string[]; refreshed_at?: IsoTime; [more: string]: unknown };
  openai_test?: { ok: boolean; reason?: string; status?: number; models?: unknown; checked_at: IsoTime };
  connection_check?: { checked_at: IsoTime; ok: boolean; checks: ConnectionCheckItem[] };
  connection_settings?: { values: Record<string, string>; updated_at?: IsoTime; run_number?: number };
  scheduler?: { last_started_at?: IsoTime | null; last_finished_at?: IsoTime | null };
}

/** A new, empty state (same as studio/store.py empty_state). */
export function emptyState(now: Date = new Date()): State {
  return {
    version: 1,
    updated_at: now.toISOString(),
    drafts: [], schedules: [], operations: [],
    posted: { image: [], video: [], question: [], news: [] },
  };
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Light check that a parsed JSON value has the main shape of a state file. */
export function isState(value: unknown): value is State {
  if (!isObject(value)) return false;
  const posted = value.posted;
  return typeof value.version === 'number' && Array.isArray(value.drafts)
    && Array.isArray(value.schedules) && Array.isArray(value.operations)
    && isObject(posted) && ['image', 'video', 'question', 'news'].every(key => {
      const list = posted[key];
      return list === undefined || Array.isArray(list);
    });
}
