// Settings the studio reads: keys saved in the dashboard win over the server's environment,
// plus the non-secret snapshot the dashboard shows (port of studio/settings.py).
import { readSecrets, type Env } from '../secrets.js';
import type { GraphConfig } from '../providers/facebook.js';
import { WorkflowError } from '../providers/facebook.js';
import { nowIso } from '../store.js';
import { pyStrip } from './util.js';

export const VISIBLE_SETTINGS = [
  'FB_PAGE_ID', 'IG_USER_ID', 'DRIVE_FOLDER_ID', 'DRIVE_FOLDER_ID_VIDEO', 'DRIVE_FOLDER_ID_QUESTIONS',
  'OPENAI_MODEL', 'OPENAI_MODEL_VIDEO', 'OPENAI_MODEL_QUESTION', 'OPENAI_BASE_URL',
] as const;

export const SECRET_NAMES = [
  'FB_PAGE_ACCESS_TOKEN', 'FB_PAGE_ID', 'IG_USER_ID', 'OPENAI_API_KEY', 'OPENAI_BASE_URL', 'TAVILY_API_KEY',
  'OPENAI_MODEL', 'OPENAI_MODEL_VIDEO', 'OPENAI_MODEL_QUESTION', 'GOOGLE_SERVICE_ACCOUNT_JSON',
  'DRIVE_FOLDER_ID', 'DRIVE_FOLDER_ID_VIDEO', 'DRIVE_FOLDER_ID_QUESTIONS',
];

export const DEFAULT_MODEL = 'gpt-4.1-mini';

/** The keys saved in the dashboard (STUDIO_STATE_DIR/secrets.enc), limited to the known names. */
export function readSavedKeys(env: Env): Record<string, string> {
  if (!String(env.STUDIO_STATE_DIR ?? '').trim()) return {};
  const saved = readSecrets(env);
  return Object.fromEntries(Object.entries(saved).filter(([name, value]) => SECRET_NAMES.includes(name) && value)
    .map(([name, value]) => [name, String(value)]));
}

/** The environment with the dashboard's saved keys on top: saved keys win. The input is not changed. */
export function effectiveEnv(env: Env): Env {
  return { ...env, ...readSavedKeys(env) };
}

/** Everything the posting code reads. Mixes the Graph names (camelCase) and the text and Drive names (snake_case). */
export interface StudioConfig extends GraphConfig {
  openai_api_key: string;
  openai_base_url: string;
  openai_model_image: string;
  openai_model_video: string;
  openai_model_question: string;
  google_service_account_json?: string;
  google_api_key?: string;
  drive_folder_id_image: string;
  drive_folder_id_video: string;
  drive_folder_id_questions: string;
  tavily_api_key?: string;
  timezone: string;
  igUserId: string;
}

export function loadConfig(env: Env): StudioConfig {
  const require = (name: string): string => {
    const value = env[name];
    if (!value) throw new WorkflowError(`Missing required env var: ${name}`);
    return value;
  };
  const optional = (name: string): string | undefined => env[name] || undefined;
  const config: StudioConfig = {
    openai_api_key: require('OPENAI_API_KEY'),
    openai_base_url: pyStrip(env.OPENAI_BASE_URL ?? ''),
    openai_model_image: env.OPENAI_MODEL || DEFAULT_MODEL,
    openai_model_video: env.OPENAI_MODEL_VIDEO || DEFAULT_MODEL,
    openai_model_question: env.OPENAI_MODEL_QUESTION || DEFAULT_MODEL,
    drive_folder_id_image: env.DRIVE_FOLDER_ID ?? '',
    drive_folder_id_video: env.DRIVE_FOLDER_ID_VIDEO ?? '',
    drive_folder_id_questions: env.DRIVE_FOLDER_ID_QUESTIONS ?? '',
    fbPageId: require('FB_PAGE_ID'),
    fbPageAccessToken: require('FB_PAGE_ACCESS_TOKEN'),
    fbGraphVersion: env.FB_GRAPH_VERSION || 'v23.0',
    timezone: env.TIMEZONE || 'Asia/Jerusalem',
    igUserId: pyStrip(env.IG_USER_ID ?? ''),
  };
  const google = optional('GOOGLE_SERVICE_ACCOUNT_JSON');
  const apiKey = optional('GOOGLE_API_KEY');
  const tavily = optional('TAVILY_API_KEY');
  if (google) config.google_service_account_json = google;
  if (apiKey) config.google_api_key = apiKey;
  if (tavily) config.tavily_api_key = tavily;
  return config;
}

/** Save the non-secret settings in the state, for the dashboard. Never copies the whole environment. */
export function captureSettings(state: Record<string, any>, env: Env): void {
  const values: Record<string, string> = {};
  for (const name of VISIBLE_SETTINGS) {
    values[name] = pyStrip(env[name] ?? '');
    if (name.startsWith('OPENAI_MODEL') && !values[name]) values[name] = DEFAULT_MODEL;
  }
  const runNumber = Number.parseInt(env.GITHUB_RUN_NUMBER || '0', 10) || 0;
  const previous = state.connection_settings ?? {};
  // Without a run number (the local server) there is nothing to compare: always update.
  if (runNumber > 0 && runNumber < (previous.run_number ?? 0)) return; // A delayed older job must not win.
  state.connection_settings = { values, updated_at: nowIso(), run_number: runNumber };
}
