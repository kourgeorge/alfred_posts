// Safe error text for the dashboard (studio/service.py safe_error). Never keeps raw provider
// responses or addresses that carry credentials.
import { UserError as ProviderUserError } from '../providers/openai.js';
import { StoreError } from '../store.js';
import { UserError } from './util.js';

/** A command failed. The message is already safe to save and show. (Python's RuntimeError.) */
export class RunError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RunError';
  }
}

export const INSTAGRAM_ERRORS: Record<string, string> = {
  '190': 'Instagram access token is invalid or expired. Update the Page token in Settings.',
  '9004': 'Instagram could not fetch the photo or video link. Try again later.',
  '2207052': 'Instagram could not fetch the photo or video link. Try again later.',
  '36003': 'Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide).',
  '2207009': 'Instagram did not accept the photo shape. It must be between 4:5 (tall) and 1.91:1 (wide).',
  '36001': 'Instagram did not accept the photo format. Use a JPEG photo.',
  '352': 'Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio).',
  '2207026': 'Instagram did not accept the video format. Use an MP4 or MOV video (H.264, AAC audio).',
  '36004': 'The caption is too long for Instagram. Keep it under 2,200 characters.',
  '2207010': 'The caption is too long for Instagram. Keep it under 2,200 characters.',
  '9': "Instagram's daily posting limit was reached. Try again tomorrow.",
  '2207042': "Instagram's daily posting limit was reached. Try again tomorrow.",
  '2207050': 'The Instagram account is restricted. Check it in the Instagram app.',
};

/** An expected failure whose message may be shown as it is. */
export const isUserError = (error: unknown): boolean =>
  error instanceof UserError || error instanceof ProviderUserError || error instanceof StoreError;

export function instagramError(text: string): string {
  // Meta sends a general "code" and often a more exact "error_subcode".
  const subcode = /"error_subcode"\s*:\s*(\d+)/.exec(text);
  const code = /"code"\s*:\s*(\d+)/.exec(text);
  for (const match of [subcode, code]) {
    const known = match?.[1] ? INSTAGRAM_ERRORS[match[1]] : undefined;
    if (known) return known;
  }
  if (code) return `Instagram rejected the request (code ${code[1]}). Check the account link and permissions.`;
  return 'Instagram rejected the request. Check the account link and permissions.';
}

export function safeError(error: unknown): string {
  if (isUserError(error)) return (error as Error).message;
  const text = error instanceof Error ? error.message : String(error);
  if (text.startsWith('Instagram')) return instagramError(text);
  // The Facebook wrapper embeds JSON in its error. Extract a numeric provider code only.
  const match = /"code"\s*:\s*(\d+)/.exec(text);
  if (match && text.includes('Facebook')) {
    if (match[1] === '190') return 'Facebook access token is invalid or expired. Update it in Settings.';
    return `Facebook rejected the request (code ${match[1]}). Check page permissions and credentials.`;
  }
  return 'The operation failed. Check credentials and the workflow log, then refresh the dashboard.';
}
