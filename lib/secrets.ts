// Saved keys and settings. The local secrets store is one encrypted file, STUDIO_STATE_DIR/secrets.enc.
// Same format as local/secrets.js (and studio/settings.py reads it too):
// JSON {v, salt, nonce, ct, mac}, base64 values.
// ct = plaintext XOR a keystream of HMAC-SHA256(enc_key, nonce || counter);
// mac = HMAC-SHA256(mac_key, salt || nonce || ct). Values are never logged.
// The key is STUDIO_SETTINGS_KEY (32+ characters). SETTINGS_KEY is also tried
// when opening, so a file sealed with the old Telegram gateway key still opens.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { type GraphConfig, WorkflowError } from './facebook.ts';
import { nowIso } from './store.ts';
import { pyStrip } from './util.ts';

export type Env = Record<string, string | undefined>;

export class SecretsError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'SecretsError';
  }
}

const FILE = 'secrets.enc';
const MIN_KEY = 32;

const hmac = (key: string | Buffer, ...parts: Buffer[]): Buffer => {
  const h = createHmac('sha256', key);
  for (const part of parts) h.update(part);
  return h.digest();
};

/** Usable keys from the environment, best first. */
export function settingsKeys(env: Env): string[] {
  return ['STUDIO_SETTINGS_KEY', 'SETTINGS_KEY']
    .map(name => String(env[name] ?? ''))
    .filter(key => key.length >= MIN_KEY);
}

function firstKey(env: Env): string {
  const key = settingsKeys(env)[0];
  if (!key) throw new SecretsError(503, 'Saving keys from the dashboard needs STUDIO_SETTINGS_KEY (32 or more characters) in the server settings.');
  return key;
}

const derive = (key: string, salt: Buffer) => ({ enc: hmac(key, Buffer.from('enc'), salt), mac: hmac(key, Buffer.from('mac'), salt) });

function keystream(enc: Buffer, nonce: Buffer, length: number): Buffer {
  const blocks: Buffer[] = [];
  for (let i = 0; i * 32 < length; i++) {
    const counter = Buffer.alloc(4);
    counter.writeUInt32BE(i);
    blocks.push(hmac(enc, nonce, counter));
  }
  return Buffer.concat(blocks).subarray(0, length);
}

const xor = (a: Buffer, b: Buffer): Buffer => Buffer.from(a.map((byte, i) => byte ^ (b[i] ?? 0)));
const fileOf = (env: Env): string => path.join(path.resolve(String(env.STUDIO_STATE_DIR ?? '')), FILE);

function open(box: Record<string, string>, key: string): Record<string, string> | null {
  const [salt, nonce, ct, mac] = (['salt', 'nonce', 'ct', 'mac'] as const)
    .map(name => Buffer.from(String(box[name]), 'base64')) as [Buffer, Buffer, Buffer, Buffer];
  const keys = derive(key, salt);
  const expected = hmac(keys.mac, salt, nonce, ct);
  if (expected.length !== mac.length || !timingSafeEqual(expected, mac)) return null;
  return JSON.parse(xor(ct, keystream(keys.enc, nonce, ct.length)).toString('utf8'));
}

/** All saved secrets, or {} when none were saved yet. */
export function readSecrets(env: Env): Record<string, string> {
  let raw: string;
  try {
    raw = fs.readFileSync(fileOf(env), 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return {};
    throw error;
  }
  const keys = settingsKeys(env);
  if (!keys.length) firstKey(env); // throws the 503 message
  let box: Record<string, string>;
  try {
    box = JSON.parse(raw);
  } catch {
    throw new SecretsError(500, 'The saved keys could not be opened. Check STUDIO_SETTINGS_KEY.');
  }
  for (const key of keys) {
    try {
      const secrets = open(box, key);
      if (secrets) return secrets;
    } catch { /* try the next key */ }
  }
  throw new SecretsError(500, 'The saved keys could not be opened. Check STUDIO_SETTINGS_KEY.');
}

/** Save one value (the file is replaced atomically). */
export function writeSecret(env: Env, name: string, value: string): void {
  const key = firstKey(env);
  const secrets = { ...readSecrets(env), [name]: value };
  const salt = randomBytes(16);
  const nonce = randomBytes(16);
  const { enc, mac } = derive(key, salt);
  const plain = Buffer.from(JSON.stringify(secrets), 'utf8');
  const ct = xor(plain, keystream(enc, nonce, plain.length));
  const box = {
    v: 1, salt: salt.toString('base64'), nonce: nonce.toString('base64'), ct: ct.toString('base64'),
    mac: hmac(mac, salt, nonce, ct).toString('base64'),
  };
  const target = fileOf(env);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const tmp = `${target}.tmp-${randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(box), { mode: 0o600 });
  fs.renameSync(tmp, target);
}

// ---- The settings the studio reads ----
// Settings the studio reads: keys saved in the dashboard win over the server's environment,
// plus the non-secret snapshot the dashboard shows (port of studio/settings.py).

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
