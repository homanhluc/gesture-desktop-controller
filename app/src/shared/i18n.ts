import vi from './locales/vi.json';
import en from './locales/en.json';

export type Language = 'vi' | 'en';
export type TextKey = keyof typeof vi;
const TEXTS: Record<Language, Record<string, string>> = { vi, en };

/** Thiếu bản dịch thì hiện chính mã đó, để lỗi nhìn thấy được thay vì để trống. */
export function translate(language: Language, key: string, params: Record<string, string | number> = {}): string {
  const text = TEXTS[language][key] ?? key;
  return Object.entries(params).reduce((s, [name, value]) => s.replaceAll(`{${name}}`, String(value)), text);
}
export const hasText = (key: string): key is TextKey => Object.hasOwn(vi, key);
