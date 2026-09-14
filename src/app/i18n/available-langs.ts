export const AVAILABLE_LANGS = [
  { id: 'en', label: 'English' },
  { id: 'zh', label: '中文' },
  { id: 'hi', label: 'हिन्दी' },
  { id: 'es', label: 'Español' },
  { id: 'fr', label: 'Français' },
  { id: 'ar', label: 'العربية' },
  { id: 'bn', label: 'বাংলা' },
  { id: 'ja', label: '日本語' },
  { id: 'ko', label: '한국어' },
  { id: 'ca', label: 'Català' },
  { id: 'gl', label: 'Galego' },
  { id: 'eu', label: 'Euskara' },
] as const;

export type LangId = (typeof AVAILABLE_LANGS)[number]['id'];
export type LanguagePreference = 'auto' | LangId;

export const DEFAULT_LANG: LangId = 'en';

/** Languages that require right-to-left document direction. */
export const RTL_LANGS: ReadonlySet<LangId> = new Set(['ar']);

export function isLangId(value: string): value is LangId {
  return AVAILABLE_LANGS.some(lang => lang.id === value);
}

export function isRtlLang(lang: LangId): boolean {
  return RTL_LANGS.has(lang);
}
