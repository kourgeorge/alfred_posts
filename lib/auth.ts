// Sign-in, signed sessions, the login throttle and the request rules (port of gateway/core.js).
// A session token is base64(json{exp,nonce}) + "." + base64(HMAC-SHA256), keyed with
// SESSION_SECRET + NUL + STUDIO_PASSWORD, and lasts 8 hours. The browser keeps it in memory only.
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Env } from './secrets.ts';

export const SESSION_SECONDS = 8 * 60 * 60;
export const MAX_BODY = 65536;
export const UPLOAD_CHUNK = 2 * 1024 * 1024;
export const UPLOAD_ID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';

/** A problem the person can be told about. `status` is the HTTP status to answer with. */
export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = 'HttpError';
  }
}

const sign = (env: Env, data: string | Buffer): Buffer =>
  createHmac('sha256', `${env.SESSION_SECRET}\0${env.STUDIO_PASSWORD}`).update(data).digest();

const sameBytes = (a: Buffer, b: Buffer): boolean => a.length === b.length && timingSafeEqual(a, b);

/** True when `value` is the studio password. Compared as HMACs, so the time taken reveals nothing. */
export function validPassword(value: unknown, env: Env): boolean {
  if (typeof value !== 'string' || value.length > 256) return false;
  return sameBytes(sign(env, String(env.STUDIO_PASSWORD)), sign(env, value));
}

export function createSession(env: Env, now = Date.now()): string {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(now / 1000) + SESSION_SECONDS, nonce: randomUUID() }))
    .toString('base64');
  return `${payload}.${sign(env, payload).toString('base64')}`;
}

/** True for a genuine, unexpired token in an "Authorization: Bearer ..." header. */
export function authenticated(header: string | undefined, env: Env, now = Date.now()): boolean {
  try {
    const text = header ?? '';
    if (!text.startsWith('Bearer ') || text.length > 1024) return false;
    const parts = text.slice(7).split('.');
    if (parts.length !== 2) return false;
    const [payload, mac] = parts as [string, string];
    const given = Buffer.from(mac, 'base64');
    if (given.toString('base64') !== mac || !sameBytes(sign(env, payload), given)) return false;
    const value = JSON.parse(Buffer.from(payload, 'base64').toString('utf8'));
    const seconds = Math.floor(now / 1000);
    return Number.isInteger(value.exp) && value.exp > seconds && value.exp <= seconds + SESSION_SECONDS;
  } catch {
    return false;
  }
}

/** The visitor's address behind Caddy: the last X-Forwarded-For entry (Caddy adds it), else X-Real-IP, else the socket. */
export function clientIp(headers: Record<string, string | string[] | undefined>, fallback: string): string {
  const one = (name: string): string => {
    const value = headers[name];
    return String(Array.isArray(value) ? value[0] : value ?? '');
  };
  const forwarded = one('x-forwarded-for').split(',').map(part => part.trim()).filter(Boolean).at(-1);
  return forwarded || one('x-real-ip').trim() || fallback || 'unknown';
}

/** At most 10 login tries per address per 10 minutes, and at most 2048 addresses held. */
export class LoginThrottle {
  private attempts = new Map<string, { count: number; until: number }>();

  check(ip: string, now = Date.now()): void {
    for (const [key, value] of this.attempts) if (value.until <= now) this.attempts.delete(key);
    let entry = this.attempts.get(ip);
    if (!entry) {
      if (this.attempts.size >= 2048) throw new HttpError(429, 'Please wait a few minutes before trying again.');
      entry = { count: 0, until: now + 10 * 60 * 1000 };
      this.attempts.set(ip, entry);
    }
    if (++entry.count > 10) throw new HttpError(429, 'Too many login attempts. Please try again in 10 minutes.');
  }
}

/** The JSON of a request: JSON content type, at most `limit` bytes. */
export function parseJson(contentType: string | undefined, body: unknown, limit = MAX_BODY): any {
  if (!String(contentType ?? '').startsWith('application/json')) throw new HttpError(415, 'Use JSON for this request.');
  if (!Buffer.isBuffer(body) || !body.length) throw new HttpError(400, 'A request body is required.');
  if (body.length > limit) throw new HttpError(413, 'This request is too large.');
  try {
    return JSON.parse(body.toString('utf8'));
  } catch {
    throw new HttpError(400, 'Invalid JSON.');
  }
}

const BASE64_DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * The number of bytes a padded base64 string stands for, or -1 when it is not one.
 * Checks without decoding, so large upload parts stay cheap.
 */
export function base64Size(value: unknown): number {
  if (typeof value !== 'string' || !value.length || value.length % 4) return -1;
  const pad = value.endsWith('==') ? 2 : value.endsWith('=') ? 1 : 0;
  const firstPad = value.indexOf('=');
  if (firstPad !== -1 && firstPad !== value.length - pad) return -1;
  if (/[^A-Za-z0-9+/=]/.test(value)) return -1;
  // The unused low bits of the last digit must be zero, as a base64 writer leaves them.
  if (pad && BASE64_DIGITS.indexOf(value[value.length - pad - 1] as string) & (pad === 2 ? 15 : 3)) return -1;
  return value.length / 4 * 3 - pad;
}

const uploadFormats: Record<string, [string, string[]]> = {
  'image/jpeg': ['image', ['jpg', 'jpeg']], 'image/png': ['image', ['png']], 'image/webp': ['image', ['webp']],
  'video/mp4': ['video', ['mp4']], 'video/quicktime': ['video', ['mov']],
};

export interface UploadManifest {
  id: string; name: string; type: string; mime: string; size: number; parts: number; sha256: string;
}

/** The upload manifest the browser (or the Telegram bot) sends: jpg/png/webp up to 10 MB, mp4/mov up to 50 MB. */
export function uploadManifest(value: any, id: string): UploadManifest {
  const { name, type, mime, size, parts, sha256 } = value || {};
  const format = uploadFormats[mime];
  if (!format || type !== format[0] || typeof name !== 'string' || !name.trim() || name.length > 180
    || /[\x00-\x1f/\\]/.test(name) || !format[1].includes(String(name.split('.').at(-1)).toLowerCase()))
    throw new HttpError(400, 'Choose a JPG, PNG, WebP, MP4, or MOV file.');
  if (!Number.isInteger(size) || size < 1 || size > (type === 'image' ? 10 : 50) * 1024 * 1024)
    throw new HttpError(413, 'Images must be under 10 MB and videos under 50 MB.');
  if (!Number.isInteger(parts) || parts !== Math.ceil(size / UPLOAD_CHUNK)
    || typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256))
    throw new HttpError(400, 'The upload is incomplete. Choose the file again.');
  return { id, name, type, mime, size, parts, sha256 };
}
