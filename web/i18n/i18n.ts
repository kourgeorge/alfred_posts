import { translations } from './translations.ts';

export const languages = { en: 'English', he: 'עברית', ar: 'العربية' } as const;
export type Language = keyof typeof languages;
const preferenceKey = 'alfred-ui-language';
const isLanguage = (value: unknown): value is Language =>
  typeof value === 'string' && Object.hasOwn(languages, value);

let current: Language = 'en';
try {
  const saved = globalThis.localStorage?.getItem(preferenceKey);
  const browser = globalThis.navigator?.language?.split('-')[0];
  current = isLanguage(saved) ? saved : isLanguage(browser) ? browser : 'en';
} catch { /* The interface also works when browser storage is unavailable. */ }

export const locale = (): Language => current;

export function setLocale(value: string): void {
  if (!isLanguage(value)) return;
  current = value;
  try { globalThis.localStorage?.setItem(preferenceKey, value); } catch { /* Optional preference only. */ }
}

/** Translate an English message. `{name}` placeholders are filled from `values`. */
export function t(message: string, values: Record<string, string | number> = {}): string {
  const entry = translations[message];
  const text = current === 'en' ? message : entry?.[current === 'he' ? 0 : 1] ?? message;
  return String(text ?? '').replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.hasOwn(values, name) ? String(values[name]) : match);
}

/** Pending operations keep a language-independent message while the UI changes. */
export function sourceMessage(message: string | null | undefined): string {
  if (!message) return '';
  if (Object.hasOwn(translations, message)) return message;
  return Object.keys(translations).find(key => translations[key]?.includes(message)) ?? message;
}

export const number = (value: number): string => new Intl.NumberFormat(current).format(value);

export function applyLocale(): void {
  document.documentElement.lang = current;
  document.documentElement.dir = current === 'en' ? 'ltr' : 'rtl';
  document.title = t('Alfred Studio — Your publishing space');
}
