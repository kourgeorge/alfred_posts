import type { State } from '../shared/state.js';
import { t } from './i18n.js';

// The page and the API are served by the same studio server, so every call is same-origin.
// Only a short-lived studio session is held in memory. Service credentials stay server-side.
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

export const dispatch = (command: Record<string, unknown>): Promise<unknown> =>
  api('/commands', { method: 'POST', body: JSON.stringify(command) });
