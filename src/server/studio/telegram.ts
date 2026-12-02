// Tell the Telegram bot's chat how an approved command ended. Never fails the run (port of studio/telegram.py).
import type { Env } from '../secrets.js';
import { parseIso } from './util.js';
import { wallClock } from './scheduler.js';

type Json = Record<string, any>;

const MESSAGES: Record<string, Record<string, string>> = {
  en: { draft: 'Saved as a draft in Alfred Studio.', scheduled: 'Scheduled for {time}.',
    published: 'Published on Facebook: {url}', processing: 'Sent to Facebook. The video is still processing: {url}',
    unscheduled: 'Unscheduled. The post is back in your drafts.', failed: 'That did not work: {error}',
    deleted: 'The post was deleted.', saved_schedule: 'The schedule "{name}" was saved.',
    paused: 'The schedule "{name}" is paused.', resumed: 'The schedule "{name}" is on again.',
    deleted_schedule: 'The schedule was deleted.', ran_due: 'The schedule check finished.',
    missing: 'The post could not be found. Check Alfred Studio.',
    ig_published: 'Published on Instagram: {url}', ig_processing: 'Sent to Instagram. The video is still processing.',
    ig_link: 'Skipped on Instagram (link post).',
    ig_unconfirmed: 'Not sent to Instagram, because Facebook did not confirm the post.',
    ig_failed: 'Instagram did not work: {error}' },
  he: { draft: 'נשמר כטיוטה ב-Alfred Studio.', scheduled: 'תוזמן ל-{time}.',
    published: 'פורסם בפייסבוק: {url}', processing: 'נשלח לפייסבוק. הסרטון עדיין בעיבוד: {url}',
    unscheduled: 'התזמון בוטל. הפוסט חזר לטיוטות.', failed: 'זה לא הצליח: {error}',
    deleted: 'הפוסט נמחק.', saved_schedule: 'התזמון "{name}" נשמר.',
    paused: 'התזמון "{name}" הושהה.', resumed: 'התזמון "{name}" פועל שוב.',
    deleted_schedule: 'התזמון נמחק.', ran_due: 'בדיקת התזמונים הסתיימה.',
    missing: 'הפוסט לא נמצא. בדקו ב-Alfred Studio.',
    ig_published: 'פורסם באינסטגרם: {url}', ig_processing: 'נשלח לאינסטגרם. הסרטון עדיין בעיבוד.',
    ig_link: 'דילגנו על אינסטגרם (פוסט עם קישור).',
    ig_unconfirmed: 'לא נשלח לאינסטגרם, כי פייסבוק לא אישר את הפוסט.',
    ig_failed: 'אינסטגרם לא הצליח: {error}' },
};

type Text = Record<string, string>;
const fill = (template: string | undefined, values: Record<string, unknown>): string =>
  (template ?? '').replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

/** One line about Instagram, or null when the post did not go there. */
function instagramLine(text: Text, draft: Json): string | null {
  const record = draft.instagram;
  if (!record || typeof record !== 'object' || Array.isArray(record)) return null;
  const status = record.status;
  if (status === 'published') return fill(text.ig_published, { url: record.url || '' });
  if (status === 'processing' || status === 'publishing') return text.ig_processing ?? null;
  if (status === 'skipped') return (record.reason === 'link' ? text.ig_link : text.ig_unconfirmed) ?? null;
  return fill(text.ig_failed, { error: record.error || status });
}

const pad = (n: number): string => String(n).padStart(2, '0');

export function message(command: Json, state: Json, error?: string | null): string {
  const text = MESSAGES[command.notify_language] ?? MESSAGES.en as Text;
  const action = command.action;
  if (error) return fill(text.failed, { error });
  if (action === 'cancel_draft') return text.unscheduled ?? '';
  if (action === 'delete_draft') return text.deleted ?? '';
  if (action === 'run_due') return text.ran_due ?? '';
  if (action === 'delete_schedule') return text.deleted_schedule ?? '';
  if (action === 'save_schedule' || action === 'toggle_schedule') {
    const scheduleId = command.schedule_id || command.id;
    const schedule = (state.schedules ?? []).find((s: Json) => s.id === scheduleId);
    const name = schedule ? schedule.name : (command.schedule?.name ?? '');
    if (action === 'toggle_schedule') return fill(command.enabled ? text.resumed : text.paused, { name });
    return fill(text.saved_schedule, { name });
  }
  let draftId: string | undefined;
  if (action === 'recover_missed') {
    const missed = (state.missed_runs ?? []).find((r: Json) => r.id === command.missed_id);
    draftId = missed && (missed.draft_id || missed.id);
  } else {
    draftId = command.draft_id || command.id;
  }
  const draft = (state.drafts ?? []).find((d: Json) => d.id === draftId);
  if (!draft) return text.missing ?? '';
  if (draft.status === 'published' || draft.status === 'processing') {
    // One line per network: Facebook first, then Instagram.
    const lines = draft.facebook_url ? [fill(text[draft.status], { url: draft.facebook_url })] : [];
    lines.push(instagramLine(text, draft) ?? '');
    return lines.filter(Boolean).join('\n') || fill(text[draft.status], { url: '' });
  }
  if (draft.status === 'scheduled') {
    const at = parseIso(draft.scheduled_at);
    const w = at ? wallClock(at.date, 'Asia/Jerusalem') : null;
    const time = w ? `${pad(w.day)}/${pad(w.month)}/${w.year} ${pad(w.hour)}:${pad(w.minute)}` : '';
    return fill(text.scheduled, { time });
  }
  return text.draft ?? '';
}

export interface NotifyOptions { env: Env; fetchFn?: typeof fetch; log?: (text: string) => void }

export async function notify(command: Json, store: { read(): Promise<{ state: Json }> }, options: NotifyOptions,
  error?: string | null): Promise<void> {
  const chatId = command.notify_chat_id;
  const token = options.env.TELEGRAM_BOT_TOKEN;
  if (!chatId || !token) return;
  try {
    const { state } = await store.read();
    await (options.fetchFn ?? fetch)(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(20000),
      body: JSON.stringify({ chat_id: chatId, text: message(command, state, error) }),
    });
  } catch {
    // The address contains the bot token: never log the error.
    (options.log ?? console.log)('Telegram notification failed.');
  }
}
