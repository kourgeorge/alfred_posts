import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SecretsError, readSecrets, writeSecret } from '../../src/server/secrets.js';

const KEY = 'k'.repeat(40);
const fixtures = path.join(import.meta.dirname, '..', 'fixtures');
let dir: string;

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-secrets-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('secrets.enc', () => {
  it('saves encrypted and reads back, keeping earlier values', () => {
    const env = { STUDIO_STATE_DIR: path.join(dir, 'state'), STUDIO_SETTINGS_KEY: KEY };
    writeSecret(env, 'OPENAI_API_KEY', 'sk-plain-secret');
    writeSecret(env, 'TAVILY_API_KEY', 'tv-value');
    const stored = fs.readFileSync(path.join(dir, 'state', 'secrets.enc'), 'utf8');
    expect(stored).not.toContain('sk-plain-secret');
    expect(Object.keys(JSON.parse(stored)).sort()).toEqual(['ct', 'mac', 'nonce', 'salt', 'v']);
    expect(readSecrets(env)).toEqual({ OPENAI_API_KEY: 'sk-plain-secret', TAVILY_API_KEY: 'tv-value' });
    expect(fs.statSync(path.join(dir, 'state', 'secrets.enc')).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(path.join(dir, 'state'))).toEqual(['secrets.enc']);
  });

  it('opens a file written by the old local/secrets.js', () => {
    const env = { STUDIO_STATE_DIR: path.join(fixtures, 'legacy-secrets'), STUDIO_SETTINGS_KEY: KEY };
    expect(readSecrets(env)).toEqual({ OPENAI_API_KEY: 'sk-legacy-value', TAVILY_API_KEY: 'tv-ünï' });
  });

  it('also opens with SETTINGS_KEY, and prefers STUDIO_SETTINGS_KEY', () => {
    const legacy = path.join(fixtures, 'legacy-secrets');
    expect(readSecrets({ STUDIO_STATE_DIR: legacy, SETTINGS_KEY: KEY }).OPENAI_API_KEY).toBe('sk-legacy-value');
    expect(readSecrets({ STUDIO_STATE_DIR: legacy, STUDIO_SETTINGS_KEY: 'z'.repeat(40), SETTINGS_KEY: KEY })
      .OPENAI_API_KEY).toBe('sk-legacy-value');
    const env = { STUDIO_STATE_DIR: dir, STUDIO_SETTINGS_KEY: KEY };
    writeSecret(env, 'A', 'b');
    expect(readSecrets({ STUDIO_STATE_DIR: dir, SETTINGS_KEY: KEY })).toEqual({ A: 'b' });
  });

  it('returns {} when nothing was saved', () => {
    expect(readSecrets({ STUDIO_STATE_DIR: dir })).toEqual({});
  });

  it('does not leak values when the key is wrong or missing', () => {
    const env = { STUDIO_STATE_DIR: dir, STUDIO_SETTINGS_KEY: KEY };
    writeSecret(env, 'OPENAI_API_KEY', 'sk-secret-xyz');
    for (const bad of [{ STUDIO_SETTINGS_KEY: 'z'.repeat(40) }, {}, { STUDIO_SETTINGS_KEY: 'short' }]) {
      let caught: any;
      try { readSecrets({ STUDIO_STATE_DIR: dir, ...bad }); } catch (error) { caught = error; }
      expect(caught).toBeInstanceOf(SecretsError);
      expect(caught.message).not.toContain('sk-secret-xyz');
    }
  });

  it('refuses to save without a long enough key', () => {
    expect(() => writeSecret({ STUDIO_STATE_DIR: dir, STUDIO_SETTINGS_KEY: 'short' }, 'A', 'b')).toThrow(SecretsError);
    expect(fs.existsSync(path.join(dir, 'secrets.enc'))).toBe(false);
  });

  it('writes the documented file shape (v, 16-byte salt and nonce)', () => {
    const env = { STUDIO_STATE_DIR: dir, STUDIO_SETTINGS_KEY: KEY };
    writeSecret(env, 'FB_PAGE_ID', '123');
    const box = JSON.parse(fs.readFileSync(path.join(dir, 'secrets.enc'), 'utf8'));
    expect(box.v).toBe(1);
    expect(Buffer.from(box.salt, 'base64')).toHaveLength(16);
    expect(Buffer.from(box.nonce, 'base64')).toHaveLength(16);
  });
});
