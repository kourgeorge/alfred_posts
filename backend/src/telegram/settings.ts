// Telegram bot settings managed from the dashboard (Settings -> Telegram bot), port of gateway/telegram-settings.js.
// Stored in telegram/settings.json. The bot token and the OpenAI key are encrypted (AES-GCM) with
// STUDIO_SETTINGS_KEY (the old SETTINGS_KEY also opens existing files) and are never returned to a browser.
// Saved values take priority over server variables of the same name.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { HttpError } from '../auth.js';
import { settingsKeys, type Env } from '../secrets.js';
import { openaiBaseUrl } from '../studio/openai_base.js';

const FILE = 'telegram/settings.json';
const SECRET_FIELDS = ['TELEGRAM_BOT_TOKEN', 'OPENAI_API_KEY'] as const;

type Json = Record<string, any>;

/** The two small private-file calls the settings need (FileStore has both). */
export interface SettingsStore {
  readText(file: string): Promise<{ text: string; sha: string } | null>;
  writeText(file: string, text: string, sha?: string): Promise<boolean>;
}

export interface BotSettings {
  enabled: boolean;
  users: string[];
  model: string;
  token: string;
  openaiKey: string;
  openaiBase: string;
  revision: number;
}

export interface SettingsDeps {
  env: Env;
  store: SettingsStore;
  fetchFn?: typeof fetch;
  log?: (...text: unknown[]) => void;
}

const aesKey = (key: string): Buffer => createHash('sha256').update(key).digest();

function seal(env: Env, value: string): { iv: string; data: string } {
  const key = settingsKeys(env)[0];
  if (!key) throw new HttpError(503, 'Saving keys from the dashboard needs STUDIO_SETTINGS_KEY (32 or more characters) in the server settings.');
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', aesKey(key), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]);
  return { iv: iv.toString('base64'), data: data.toString('base64') };
}

function open(env: Env, sealed: { iv: string; data: string }): string {
  const bytes = Buffer.from(sealed.data, 'base64');
  for (const key of settingsKeys(env)) {
    try {
      const decipher = createDecipheriv('aes-256-gcm', aesKey(key), Buffer.from(sealed.iv, 'base64'));
      decipher.setAuthTag(bytes.subarray(bytes.length - 16));
      return Buffer.concat([decipher.update(bytes.subarray(0, bytes.length - 16)), decipher.final()]).toString('utf8');
    } catch { /* try the next key */ }
  }
  throw new Error('Cannot open.');
}

async function read(deps: SettingsDeps): Promise<{ saved: Json; sha: string | undefined }> {
  const file = await deps.store.readText(FILE);
  return { saved: file ? JSON.parse(file.text) : {}, sha: file?.sha };
}

const userList = (value: unknown): string[] => String(value ?? '').split(',').map(id => id.trim()).filter(Boolean);

/** The bot's effective settings: saved values first, then server variables. */
export async function botSettings(deps: SettingsDeps): Promise<BotSettings> {
  const { env } = deps;
  const { saved } = await read(deps);
  const secrets: Record<string, string> = {};
  for (const name of SECRET_FIELDS) {
    if (!saved.secrets?.[name]) continue;
    try { secrets[name] = open(env, saved.secrets[name]); } catch { (deps.log ?? console.error)('Telegram setting could not be decrypted', name); }
  }
  return {
    enabled: saved.enabled !== false,
    users: saved.users ? (saved.users as unknown[]).map(String) : userList(env.TELEGRAM_ALLOWED_USER_IDS),
    model: saved.model ?? env.TELEGRAM_OPENAI_MODEL ?? '',
    token: secrets.TELEGRAM_BOT_TOKEN || env.TELEGRAM_BOT_TOKEN || '',
    openaiKey: secrets.OPENAI_API_KEY || env.OPENAI_API_KEY || '',
    openaiBase: saved.openai_base ?? env.OPENAI_BASE_URL ?? '',
    revision: saved.revision ?? 0,
  };
}

async function telegram(deps: SettingsDeps, token: string, method: string, params: Json = {}): Promise<any> {
  let response: Response;
  try {
    response = await (deps.fetchFn ?? fetch)(`https://api.telegram.org/bot${token}/${method}`, { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(params), signal: AbortSignal.timeout(20000) });
  } catch { throw new HttpError(502, 'Telegram could not be reached. Try again shortly.'); }
  const value = await response.json().catch(() => null) as Json | null;
  if (response.status === 401 || response.status === 404) throw new HttpError(400, 'Telegram did not accept this bot token. Check it in @BotFather.');
  if (!response.ok || !value?.ok) throw new HttpError(502, 'Telegram could not complete this request. Try again shortly.');
  return value.result;
}

const webhookUrl = (origin: string): string => new URL('/telegram/webhook', origin).href;

/** GET /api/telegram: what the dashboard shows. Never includes keys or tokens. */
export async function telegramStatus(origin: string, deps: SettingsDeps): Promise<Json> {
  const { env } = deps;
  const settings = await botSettings(deps);
  const status: Json = { enabled: settings.enabled, users: settings.users, model: settings.model, revision: settings.revision,
    token_set: Boolean(settings.token), openai_key_set: Boolean(settings.openaiKey),
    webhook_secret_set: Boolean(env.TELEGRAM_WEBHOOK_SECRET), settings_key_set: settingsKeys(env).length > 0,
    bot: null, connected: false, pending_updates: 0, last_error: null, last_error_at: null };
  if (!settings.token) return status;
  try {
    const [me, info] = await Promise.all([telegram(deps, settings.token, 'getMe'), telegram(deps, settings.token, 'getWebhookInfo')]);
    Object.assign(status, { bot: { username: me.username, name: me.first_name }, connected: info.url === webhookUrl(origin),
      webhook_elsewhere: Boolean(info.url) && info.url !== webhookUrl(origin), pending_updates: info.pending_update_count ?? 0,
      last_error: info.last_error_message ?? null,
      last_error_at: info.last_error_date ? new Date(info.last_error_date * 1000).toISOString() : null });
  } catch (error) { status.telegram_error = (error as Error).message; }
  return status;
}

function validate(value: any): Json {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new HttpError(400, 'Invalid Telegram settings.');
  const allowed = new Set(['enabled', 'users', 'model', 'revision', 'TELEGRAM_BOT_TOKEN', 'OPENAI_API_KEY', 'OPENAI_BASE_URL']);
  if (Object.keys(value).some(name => !allowed.has(name))) throw new HttpError(400, 'Invalid Telegram settings.');
  if (!Number.isInteger(value.revision) || value.revision < 0) throw new HttpError(400, 'Invalid Telegram settings.');
  if (value.enabled !== undefined && typeof value.enabled !== 'boolean') throw new HttpError(400, 'Invalid Telegram settings.');
  if (value.users !== undefined && (!Array.isArray(value.users) || value.users.length > 20
    || value.users.some((id: unknown) => typeof id !== 'string' || !/^\d{1,20}$/.test(id))))
    throw new HttpError(400, 'Telegram user IDs contain only numbers. Add up to 20.');
  if (value.model !== undefined && (typeof value.model !== 'string' || !/^[a-zA-Z0-9._-]{0,150}$/.test(value.model)))
    throw new HttpError(400, 'Choose a model from the list.');
  if (value.TELEGRAM_BOT_TOKEN !== undefined && (typeof value.TELEGRAM_BOT_TOKEN !== 'string' || !/^\d{5,20}:[A-Za-z0-9_-]{30,60}$/.test(value.TELEGRAM_BOT_TOKEN)))
    throw new HttpError(400, 'This does not look like a bot token from @BotFather.');
  if (value.OPENAI_API_KEY !== undefined && (typeof value.OPENAI_API_KEY !== 'string' || !/^\S{20,512}$/.test(value.OPENAI_API_KEY)))
    throw new HttpError(400, 'Enter a valid OpenAI API key.');
  if (value.OPENAI_BASE_URL !== undefined) {
    if (typeof value.OPENAI_BASE_URL !== 'string') throw new HttpError(400, 'Invalid Telegram settings.');
    try { openaiBaseUrl(value.OPENAI_BASE_URL); } catch (error) { throw new HttpError(400, (error as Error).message); }
  }
  return value;
}

/** PUT /api/telegram: save settings. A new bot token is checked with Telegram and connected. */
export async function saveTelegram(origin: string, deps: SettingsDeps, input: unknown): Promise<Json> {
  const value = validate(input);
  if (value.TELEGRAM_BOT_TOKEN) await telegram(deps, value.TELEGRAM_BOT_TOKEN, 'getMe');
  const sealed: Json = {};
  for (const name of SECRET_FIELDS) if (value[name]) sealed[name] = seal(deps.env, value[name]);
  for (let attempt = 0; attempt < 4; attempt++) {
    const { saved, sha } = await read(deps);
    if ((saved.revision ?? 0) !== value.revision)
      throw new HttpError(409, 'These settings changed in another session. Reload them and try again.');
    const next: Json = { ...saved, revision: value.revision + 1, updated_at: new Date().toISOString(),
      secrets: { ...saved.secrets, ...sealed } };
    for (const name of ['enabled', 'users', 'model']) if (value[name] !== undefined) next[name] = value[name];
    if (value.OPENAI_BASE_URL !== undefined) next.openai_base = value.OPENAI_BASE_URL.trim();
    if (await deps.store.writeText(FILE, JSON.stringify(next), sha)) {
      if (value.TELEGRAM_BOT_TOKEN) await connectTelegram(origin, deps);
      return telegramStatus(origin, deps);
    }
  }
  throw new HttpError(503, 'The settings are busy. Try again shortly.');
}

/** POST /api/telegram/connect: point the bot at this server. */
export async function connectTelegram(origin: string, deps: SettingsDeps): Promise<Json> {
  const settings = await botSettings(deps);
  if (!settings.token) throw new HttpError(400, 'Add a bot token first.');
  if (!deps.env.TELEGRAM_WEBHOOK_SECRET) throw new HttpError(503, 'The server setting TELEGRAM_WEBHOOK_SECRET is not set.');
  await telegram(deps, settings.token, 'setWebhook', { url: webhookUrl(origin), secret_token: deps.env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ['message', 'callback_query'], max_connections: 5 });
  await telegram(deps, settings.token, 'setMyCommands', { commands: [{ command: 'start', description: 'How to use this bot' },
    { command: 'reset', description: 'Start a new conversation' }] }).catch(() => {});
  return telegramStatus(origin, deps);
}
