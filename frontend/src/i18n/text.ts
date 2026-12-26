import type { Lang } from '../types/cutting';

/** Text produced outside React (engine, errors): keep every language, choose when showing it. */
export interface LocalText {
  vi: string;
  en: string;
}

/** L('tiếng Việt', 'English') for text written next to the markup. Both sides are required. */
export const pick =
  (lang: Lang) =>
  <T,>(vi: T, en: T): T =>
    lang === 'vi' ? vi : en;

/** Shows engine text. A remote engine may still send plain strings. */
export const say = (lang: Lang, text: LocalText | string): string =>
  typeof text === 'string' ? text : lang === 'vi' ? text.vi : text.en;

/** Numbers follow the language: 1.234,50 in Vietnamese, 1,234.50 in English. */
export const num = (lang: Lang, value: number, digits = 0): string =>
  value.toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-US', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });

/** An error whose message is shown to the user in the current language. */
export class LocalError extends Error {
  text: LocalText;
  constructor(text: LocalText) {
    super(text.en);
    this.text = text;
  }
}
