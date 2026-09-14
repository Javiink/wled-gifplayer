export const AVAILABLE_LANGS = [
  { id: 'en', label: 'English' },
] as const;

export type LangId = (typeof AVAILABLE_LANGS)[number]['id'];
export type LanguagePreference = 'auto' | LangId;

export const DEFAULT_LANG: LangId = 'en';

export function isLangId(value: string): value is LangId {
  return AVAILABLE_LANGS.some(lang => lang.id === value);
}
