// The local secrets store: one encrypted file, STUDIO_STATE_DIR/secrets.enc.
// The key comes from the server's environment (STUDIO_SETTINGS_KEY, 32+ characters).
// Format (studio/settings.py reads the same): JSON {v, salt, nonce, ct, mac}, base64 values.
// ct = plaintext XOR a keystream of HMAC-SHA256(enc_key, nonce || counter);
// mac = HMAC-SHA256(mac_key, salt || nonce || ct). Values are never logged.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { HttpError } from '../gateway/core.js';

const FILE = 'secrets.enc';
const hmac = (key, ...parts) => { const h = createHmac('sha256', key); parts.forEach(p => h.update(p)); return h.digest(); };

function keys(env, salt) {
  const key = String(env.STUDIO_SETTINGS_KEY ?? '');
  if (key.length < 32) throw new HttpError(503, 'Saving keys from the dashboard needs STUDIO_SETTINGS_KEY (32 or more characters) in the server settings.');
  return { enc: hmac(key, 'enc', salt), mac: hmac(key, 'mac', salt) };
}

function keystream(enc, nonce, length) {
  const blocks = [];
  for (let i = 0; i * 32 < length; i++) {
    const counter = Buffer.alloc(4); counter.writeUInt32BE(i);
    blocks.push(hmac(enc, nonce, counter));
  }
  return Buffer.concat(blocks).subarray(0, length);
}

const xor = (a, b) => Buffer.from(a.map((byte, i) => byte ^ b[i]));
const file = env => path.join(path.resolve(String(env.STUDIO_STATE_DIR ?? '')), FILE);

export function readSecrets(env) {
  let raw;
  try { raw = fs.readFileSync(file(env), 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
  try {
    const box = JSON.parse(raw);
    const [salt, nonce, ct, mac] = ['salt', 'nonce', 'ct', 'mac'].map(name => Buffer.from(box[name], 'base64'));
    const { enc, mac: macKey } = keys(env, salt);
    const expected = hmac(macKey, salt, nonce, ct);
    if (expected.length !== mac.length || !timingSafeEqual(expected, mac)) throw new Error('mac');
    return JSON.parse(xor(ct, keystream(enc, nonce, ct.length)).toString('utf8'));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(500, 'The saved keys could not be opened. Check STUDIO_SETTINGS_KEY.');
  }
}

export function writeSecret(env, name, value) {
  const secrets = { ...readSecrets(env), [name]: value };
  const salt = randomBytes(16); const nonce = randomBytes(16);
  const { enc, mac } = keys(env, salt);
  const plain = Buffer.from(JSON.stringify(secrets), 'utf8');
  const ct = xor(plain, keystream(enc, nonce, plain.length));
  const box = { v: 1, salt: salt.toString('base64'), nonce: nonce.toString('base64'), ct: ct.toString('base64'),
    mac: hmac(mac, salt, nonce, ct).toString('base64') };
  const target = file(env);
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const tmp = `${target}.tmp-${randomBytes(6).toString('hex')}`;
  fs.writeFileSync(tmp, JSON.stringify(box), { mode: 0o600 });
  fs.renameSync(tmp, target);
}
