// The address of the OpenAI-compatible server (OpenAI itself, LiteLLM, or another one).
// Empty means OpenAI. Mirrors openai_base_url in config.py.
export const OPENAI_DEFAULT_BASE = 'https://api.openai.com/v1';
export const BAD_BASE_URL = 'The API base URL is not valid. Use an https:// address (http:// only for localhost).';
const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]']);

/** Returns the cleaned base URL (no trailing slash), or OpenAI's when empty. Throws on a bad one. */
export function openaiBaseUrl(value?: unknown): string {
  const text = String(value ?? '').trim();
  if (!text) return OPENAI_DEFAULT_BASE;
  let url: URL;
  try { url = new URL(text); } catch { throw new Error(BAD_BASE_URL); }
  const secure = url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL.has(url.hostname));
  if (!secure || url.username || url.password || url.search || url.hash || /\s/.test(text)) throw new Error(BAD_BASE_URL);
  return `${url.protocol}//${url.host}${url.pathname.replace(/\/+$/, '')}`;
}
