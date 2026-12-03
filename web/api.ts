// The page and the API are served by the same studio server, so every call is same-origin.
// Only a short-lived studio session is held in memory. Service credentials stay server-side.
import type { State } from '../lib/state.ts';
import { t } from './i18n/i18n.ts';

let sessionToken = '';
let generation = 0;

export const connected = (): boolean => Boolean(sessionToken);
export function disconnect(): void { sessionToken = ''; generation++; }

export async function api<T = unknown>(path: string, options: RequestInit = {}): Promise<T> {
  const current = generation;
  const result = await fetch(`/api${path}`, {
    ...options, cache: 'no-store', credentials: 'omit', redirect: 'error',
    headers: { 'Content-Type': 'application/json', ...(sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {}) },
  });
  const text = await result.text();
  if (current !== generation) throw new Error(t('The studio was locked. Sign in again to continue.'));
  let body: { error?: string } | null;
  try { body = text ? JSON.parse(text) as { error?: string } : null; }
  catch { throw new Error(t('The studio connection is unavailable. Please try again shortly.')); }
  if (!result.ok) {
    if (result.status === 401 && sessionToken) {
      disconnect();
      window.dispatchEvent(new Event('studio-locked'));
    }
    throw new Error(body?.error || t('The studio could not complete this request. Please try again.'));
  }
  return body as T;
}

export async function connect(password: string): Promise<void> {
  disconnect();
  try {
    const info = await api<{ token?: string }>('/login', { method: 'POST', body: JSON.stringify({ password }) });
    if (!info?.token) throw new Error(t('The studio connection returned an invalid session.'));
    sessionToken = info.token;
  } catch (error) { disconnect(); throw error; }
}

export const readState = (): Promise<State> => api<State>('/state');

// Draft images are not part of the state: each one is fetched once, when a draft is shown.
const previews = new Map<string, Promise<string | null>>();
export function loadPreview(id: string): Promise<string | null> {
  let preview = previews.get(id);
  if (!preview) {
    const current = generation;
    preview = fetch(`/api/previews/${encodeURIComponent(id)}`, {
      cache: 'force-cache', credentials: 'omit', redirect: 'error',
      headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {},
    }).then(async result => {
      if (!result.ok || current !== generation) throw new Error('unavailable');
      return URL.createObjectURL(await result.blob());
    }).catch(() => { previews.delete(id); return null; });
    previews.set(id, preview);
  }
  return preview;
}

/** Settings → Telegram bot. Keys are sent once and never returned: the status only says whether each one is set. */
export interface BotStatus {
  revision: number; enabled: boolean; users: string[]; model: string;
  bot?: { username: string } | null;
  token_set: boolean; openai_key_set: boolean;
  connected?: boolean; webhook_elsewhere?: boolean; telegram_error?: string;
  last_error?: string; last_error_at?: string; pending_updates?: number;
}
export const telegramStatus = (): Promise<BotStatus> => api<BotStatus>('/telegram');
export const saveTelegram = (value: Record<string, unknown>): Promise<BotStatus> =>
  api<BotStatus>('/telegram', { method: 'PUT', body: JSON.stringify(value) });
export const connectTelegram = (): Promise<BotStatus> => api<BotStatus>('/telegram/connect', { method: 'POST' });

/** The value of one saved key, for the Show button (signed-in only). */
export async function secretValue(name: string): Promise<string> {
  return (await api<{ value: string }>(`/secrets/${name}/value`)).value;
}
export async function telegramValue(name: string): Promise<string> {
  return (await api<{ value: string }>(`/telegram/${name}/value`)).value;
}

/** The names of the credentials that are saved (never their values). */
export async function secretsStatus(): Promise<Set<string>> {
  const result = await api<{ secrets: { name: string }[] }>('/secrets');
  return new Set(result.secrets.map(secret => secret.name));
}

/** Saves each credential on its own; the message says which ones were saved before a failure. */
export async function saveSecrets(values: Record<string, string>): Promise<string[]> {
  const saved: string[] = [];
  for (const [name, value] of Object.entries(values)) {
    try {
      await api(`/secrets/${name}`, { method: 'PUT', body: JSON.stringify({ value }) });
      saved.push(name);
    } catch (error) {
      throw new Error(`${saved.length ? `${t('Saved {names}.', { names: saved.join(', ') })} ` : ''}${t('{name} was not saved. {error}', { name, error: t((error as Error).message) })}`);
    }
  }
  return saved;
}

export const dispatch =(command: Record<string, unknown>): Promise<unknown> =>
  api('/commands', { method: 'POST', body: JSON.stringify(command) });
