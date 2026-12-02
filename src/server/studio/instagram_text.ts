// Instagram caption text (port of instagram_lines_prompt and generate_instagram_caption in content.py).
import { complete, type TextConfig, DEFAULT_PROMPTS } from './content.js';
import { pyStrip } from './util.js';

export const INSTAGRAM_CAPTION_LIMIT = 2200;

type CompleteFn = (config: TextConfig, model: string, system: string, user: string) => Promise<string>;

const lineText = (lines: unknown): string => (typeof lines === 'string' ? pyStrip(lines) : '');

/** Add the post type's Instagram caption lines to a prompt (Instagram-only posts). */
export function instagramLinesPrompt(prompt: string | null | undefined, postType: string, lines: unknown): string | null {
  const extra = lineText(lines);
  if (!extra) return prompt ?? null;
  const fallback = (DEFAULT_PROMPTS as Record<string, string>)[postType] ?? '';
  return (prompt || fallback)
    + `\n\nThis post goes to Instagram. Instagram caption instructions:\n${extra}\n`
    + `Keep the whole caption under ${INSTAGRAM_CAPTION_LIMIT} characters.`;
}

/** Rewrite a finished Facebook caption as an Instagram caption. Facts, links and quiz details stay as they are. */
export async function instagramCaptionText(config: TextConfig, postType: string, text: string, lines: unknown,
  completeFn: CompleteFn = complete): Promise<string> {
  const model = (postType === 'video' ? config.openai_model_video : config.openai_model_image) ?? '';
  let system = 'You adapt a finished social media caption for Instagram. Keep the same language, facts, '
    + 'names, quiz questions and answer options. Never reveal or hint at a quiz answer. Do not invent '
    + `facts. Return only the caption text, under ${INSTAGRAM_CAPTION_LIMIT} characters.`;
  const extra = lineText(lines);
  if (extra) system += `\n\nInstagram caption instructions:\n${extra}`;
  const reply = await completeFn(config, model, system, `Facebook caption:\n${text}`);
  return [...reply].slice(0, INSTAGRAM_CAPTION_LIMIT).join('');
}
