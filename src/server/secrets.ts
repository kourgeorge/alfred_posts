// The local secrets store: one encrypted file, STUDIO_STATE_DIR/secrets.enc.
// Same format as local/secrets.js (and studio/settings.py reads it too):
// JSON {v, salt, nonce, ct, mac}, base64 values.
// ct = plaintext XOR a keystream of HMAC-SHA256(enc_key, nonce || counter);
// mac = HMAC-SHA256(mac_key, salt || nonce || ct). Values are never logged.
// The key is STUDIO_SETTINGS_KEY (32+ characters). SETTINGS_KEY is also tried
// when opening, so a file sealed with the old Telegram gateway key still opens.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export type Env = Record<string, string | undefined>;

export class SecretsError extends Error {
  constructor(public status: number, message: string) {
    super(message);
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
