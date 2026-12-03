// The built-in prompts (config/prompts.json) and caption styles (config/caption_styles.json) in the
// project folder. They are read from disk, found by walking up from this file to the folder that
// holds config/, so the same code works from backend/src/studio and from dist/server/index.js
// without copying the JSON next to the build.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PostFormat } from '../../../shared/state.js';

function findUp(file: string): string {
  const name = join('config', file);
  const codeDir = process.env.STUDIO_CODE_DIR;
  if (codeDir && existsSync(join(codeDir, name))) return join(codeDir, name);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`${file} was not found.`);
    dir = parent;
  }
}

const load = <T>(name: string): T => JSON.parse(readFileSync(findUp(name), 'utf8')) as T;

export interface CaptionStyle { label: string; instruction: string }

export const DEFAULT_PROMPTS = load<Record<PostFormat | 'news_selection', string>>('prompts.json');
export const CAPTION_STYLES = load<Record<string, CaptionStyle>>('caption_styles.json');
