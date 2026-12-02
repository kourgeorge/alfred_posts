// The built-in prompts (prompts.json) and caption styles (caption_styles.json) in the project folder.
// They are read from disk, found by walking up from this file, so the same code works from
// src/server/studio and from dist/server/studio without copying the JSON next to the build.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { PostFormat } from '../../shared/state.js';

function findUp(name: string): string {
  const codeDir = process.env.STUDIO_CODE_DIR;
  if (codeDir && existsSync(join(codeDir, name))) return join(codeDir, name);
  let dir = dirname(fileURLToPath(import.meta.url));
  for (;;) {
    const candidate = join(dir, name);
    if (existsSync(candidate)) return candidate;
    const parent = dirname(dir);
    if (parent === dir) throw new Error(`${name} was not found.`);
    dir = parent;
  }
}

const load = <T>(name: string): T => JSON.parse(readFileSync(findUp(name), 'utf8')) as T;

export interface CaptionStyle { label: string; instruction: string }

export const DEFAULT_PROMPTS = load<Record<PostFormat | 'news_selection', string>>('prompts.json');
export const CAPTION_STYLES = load<Record<string, CaptionStyle>>('caption_styles.json');
