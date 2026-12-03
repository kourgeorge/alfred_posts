import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SecretsError, readSecrets, writeSecret } from '../lib/secrets.ts';

const KEY = 'k'.repeat(40);
const fixtures = path.join(import.meta.dirname, 'fixtures');
let dir: string;

beforeEach(() => { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-secrets-')); });
afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

/** A state folder holding a copy of the old encrypted file. */
function oldState(): string {
  const state = path.join(dir, 'state');
  fs.mkdirSync(state);
  fs.copyFileSync(path.join(fixtures, 'legacy-secrets', 'secrets.enc'), path.join(state, 'secrets.enc'));
  return state;
}

describe('secrets/settings.json', () => {
  it('saves plain JSON with mode 600 and keeps earlier values', () => {
    const env = { STUDIO_SECRETS_DIR: path.join(dir, 'secrets') };
    writeSecret(env, 'OPENAI_API_KEY', 'sk-plain-secret');
    writeSecret(env, 'TAVILY_API_KEY', 'tv-value');
    const file = path.join(dir, 'secrets', 'settings.json');
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ OPENAI_API_KEY: 'sk-plain-secret', TAVILY_API_KEY: 'tv-value' });
    expect(readSecrets(env)).toEqual({ OPENAI_API_KEY: 'sk-plain-secret', TAVILY_API_KEY: 'tv-value' });
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.readdirSync(path.join(dir, 'secrets'))).toEqual(['settings.json']);
  });

  it('returns {} when nothing was saved, and refuses to save without a folder', () => {
    expect(readSecrets({ STUDIO_SECRETS_DIR: dir })).toEqual({});
    expect(readSecrets({})).toEqual({});
    expect(() => writeSecret({}, 'A', 'b')).toThrow(SecretsError);
  });

  it('migrates an old secrets.enc once, with the same values', () => {
    const state = oldState();
    const env = { STUDIO_STATE_DIR: state, STUDIO_SECRETS_DIR: path.join(dir, 'secrets'), STUDIO_SETTINGS_KEY: KEY };
    expect(readSecrets(env)).toEqual({ OPENAI_API_KEY: 'sk-legacy-value', TAVILY_API_KEY: 'tv-ünï' });
    const file = path.join(dir, 'secrets', 'settings.json');
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).OPENAI_API_KEY).toBe('sk-legacy-value');
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(fs.existsSync(path.join(state, 'secrets.enc'))).toBe(false);
    expect(fs.existsSync(path.join(state, 'secrets.enc.migrated'))).toBe(true);
    // Later reads need no key, and later saves are kept.
    writeSecret({ ...env, STUDIO_SETTINGS_KEY: undefined }, 'A', 'b');
    expect(readSecrets({ STUDIO_SECRETS_DIR: env.STUDIO_SECRETS_DIR })).toEqual({ OPENAI_API_KEY: 'sk-legacy-value', TAVILY_API_KEY: 'tv-ünï', A: 'b' });
  });

  it('migrates with the old SETTINGS_KEY name too', () => {
    const env = { STUDIO_STATE_DIR: oldState(), STUDIO_SECRETS_DIR: path.join(dir, 'secrets'), SETTINGS_KEY: KEY };
    expect(readSecrets(env).OPENAI_API_KEY).toBe('sk-legacy-value');
  });

  it('does not touch an existing settings.json, and gives a plain error when the old file cannot be opened', () => {
    const state = oldState();
    const secrets = path.join(dir, 'secrets');
    for (const bad of [{ STUDIO_SETTINGS_KEY: 'z'.repeat(40) }, {}]) {
      let caught: any;
      try { readSecrets({ STUDIO_STATE_DIR: state, STUDIO_SECRETS_DIR: secrets, ...bad }); } catch (error) { caught = error; }
      expect(caught).toBeInstanceOf(SecretsError);
      expect(caught.message).not.toContain('sk-legacy-value');
      expect(fs.existsSync(path.join(state, 'secrets.enc'))).toBe(true);
    }
    writeSecret({ STUDIO_SECRETS_DIR: secrets }, 'A', 'b');
    expect(readSecrets({ STUDIO_STATE_DIR: state, STUDIO_SECRETS_DIR: secrets })).toEqual({ A: 'b' });
    expect(fs.existsSync(path.join(state, 'secrets.enc'))).toBe(true);
  });
});
