// Local installation: state, uploads, staged media and the Telegram conversation
// live in a folder (STUDIO_STATE_DIR, the layout of studio/store.py FileStore);
// commands run by starting `python -m studio.runner` on this machine.
// Unlike the Cloudflare install, Instagram media links and Telegram both work.
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HttpError, base64 } from '../gateway/core.js';
import { activeCommands } from './scheduler.js';
import { readSecrets, writeSecret } from './secrets.js';

const UPLOAD_CHUNK = 2 * 1024 * 1024;
const CODE_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const emptyState = () => ({ version: 1, drafts: [], schedules: [], operations: [],
  posted: { image: [], video: [], question: [] } });

const root = env => {
  const dir = String(env.STUDIO_STATE_DIR ?? '').trim();
  if (!dir) throw new HttpError(503, 'The studio connection is being configured.');
  return path.resolve(dir);
};

// A relative file path inside the state folder; nothing else is ever opened.
function resolve(env, file) {
  const parts = String(file).split('/');
  if (!/^(uploads|media|telegram|previews)\//.test(file)
    || parts.some(part => !/^[A-Za-z0-9._-]+$/.test(part) || part === '.' || part === '..'))
    throw new HttpError(404, 'Not found.');
  return path.join(root(env), ...parts);
}

function readLimited(target, limit) {
  try {
    const size = fs.statSync(target).size;
    if (size > limit) throw new HttpError(502, 'This file is too large.');
    return new Uint8Array(fs.readFileSync(target));
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (['ENOENT', 'ENOTDIR', 'EISDIR'].includes(error.code)) return null;
    throw error;
  }
}

function tempFile(target, bytes) {
  fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
  const tmp = path.join(path.dirname(target), `.tmp-${randomBytes(6).toString('hex')}`);
  fs.writeFileSync(tmp, bytes, { mode: 0o600 });
  return tmp;
}

const sha1 = bytes => createHash('sha1').update(bytes).digest('hex');
const same = (a, b) => a.length === b.length && Buffer.compare(a, b) === 0;

export const localBackend = {
  name: 'local',
  origins: (env, request) => [new URL(request.url).origin,
    ...String(env.ALLOWED_ORIGINS ?? '').split(',').map(o => o.trim()).filter(Boolean)],
  loginPage: (env, request) => `${new URL(request.url).origin}/`,
  configured: env => Boolean(String(env.STUDIO_STATE_DIR ?? '').trim()),
  login: () => ({}),
  readState(env) {
    const bytes = readLimited(path.join(root(env), 'state.json'), 64 * 1024 * 1024);
    return bytes ? new TextDecoder().decode(bytes) : emptyState();
  },
  readPreview: (env, id) => readLimited(resolve(env, `previews/${id}.jpg`), 2 * 1024 * 1024),
  readMedia: (env, file, limit) => {
    if (!/^media\/[0-9a-f]{32}\/(?:manifest\.json|part-\d{2}\.bin)$/.test(file)) throw new HttpError(404, 'Not found.');
    return readLimited(resolve(env, file), limit);
  },
  async writeUpload(env, file, bytes) {
    const target = resolve(env, file);
    const tmp = tempFile(target, bytes);
    try {
      // link() fails when the file exists, so a part is only ever written once.
      fs.linkSync(tmp, target);
    } catch (error) {
      if (error.code !== 'EEXIST') throw new HttpError(503, 'The upload storage is busy. Try again shortly.');
      if (!same(bytes, fs.readFileSync(target)))
        throw new HttpError(409, 'This upload already contains a different file. Choose the file again.');
    } finally { fs.rmSync(tmp, { force: true }); }
    return { size: bytes.length };
  },
  async readUpload(env, file) {
    const bytes = readLimited(resolve(env, file), UPLOAD_CHUNK);
    if (!bytes) throw new HttpError(404, 'This uploaded file is unavailable.');
    if (bytes.length < 1) throw new HttpError(502, 'This uploaded file could not be opened.');
    return { content: base64(bytes), size: bytes.length };
  },
  // Small private files (the Telegram conversation) with compare-and-swap on a content hash.
  async readFile(env, file) {
    const bytes = readLimited(resolve(env, file), 1024 * 1024);
    return bytes ? { text: new TextDecoder().decode(bytes), sha: sha1(bytes) } : null;
  },
  async writeFile(env, file, text, sha) {
    const target = resolve(env, file);
    const current = readLimited(target, 1024 * 1024);
    if ((current ? sha1(current) : undefined) !== sha) return false;
    const tmp = tempFile(target, new TextEncoder().encode(text));
    fs.renameSync(tmp, target);
    return true;
  },
  async dispatch(env, command) {
    // One runner process per command, as a GitHub Actions run was. It finishes on its own.
    const python = env.STUDIO_PYTHON || 'python3';
    let child;
    try {
      child = spawn(python, ['-m', 'studio.runner'], { cwd: env.STUDIO_CODE_DIR || CODE_DIR, detached: true, stdio: 'ignore',
        env: { ...process.env, ...env, STUDIO_STATE_DIR: root(env), STUDIO_COMMAND: JSON.stringify(command) } });
    } catch { throw new HttpError(502, 'The studio could not start this request. Please try again shortly.'); }
    await new Promise((resolveStart, reject) => {
      child.once('error', () => reject(new HttpError(502, 'The studio could not start this request. Please try again shortly.')));
      child.once('spawn', resolveStart);
    });
    activeCommands.count += 1;
    let counted = true;
    const release = () => { if (counted) { counted = false; activeCommands.count -= 1; } };
    child.once('exit', release);
    child.once('error', release);
    child.unref();
  },
  // Credentials from the server's environment file, plus those saved in the page
  // (encrypted in secrets.enc; the runner reads them when it starts).
  secretNames: env => [...new Set([...Object.keys(env).filter(name => env[name]),
    ...(env.STUDIO_SETTINGS_KEY ? Object.keys(readSecrets(env)) : [])])],
  async putSecret(env, name, value) {
    const text = typeof value?.value === 'string' ? value.value : '';
    if (!text.trim() || text.length > 100000) throw new HttpError(400, 'Enter a value to save.');
    writeSecret(env, name, text);
  },
};
