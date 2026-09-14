/**
 * Language registry. Select order is alphabetical by `nameEn` (English name),
 * so new locales slot in automatically — no manual positioning.
 */
export const AVAILABLE_LANGS = [
  { id: 'ar', label: 'العربية', flag: '🇸🇦', nameEn: 'Arabic' },
  { id: 'eu', label: 'Euskara', flag: '🏴', nameEn: 'Basque' },
  { id: 'bn', label: 'বাংলা', flag: '🇧🇩', nameEn: 'Bengali' },
  { id: 'ca', label: 'Català', flag: '🏴', nameEn: 'Catalan' },
  { id: 'zh', label: '中文', flag: '🇨🇳', nameEn: 'Chinese' },
  { id: 'nl', label: 'Nederlands', flag: '🇳🇱', nameEn: 'Dutch' },
  { id: 'en', label: 'English', flag: '🇬🇧', nameEn: 'English' },
  { id: 'fr', label: 'Français', flag: '🇫🇷', nameEn: 'French' },
  { id: 'gl', label: 'Galego', flag: '🏴', nameEn: 'Galician' },
  { id: 'de', label: 'Deutsch', flag: '🇩🇪', nameEn: 'German' },
  { id: 'hi', label: 'हिन्दी', flag: '🇮🇳', nameEn: 'Hindi' },
  { id: 'it', label: 'Italiano', flag: '🇮🇹', nameEn: 'Italian' },
  { id: 'ja', label: '日本語', flag: '🇯🇵', nameEn: 'Japanese' },
  { id: 'ko', label: '한국어', flag: '🇰🇷', nameEn: 'Korean' },
  { id: 'pt', label: 'Português', flag: '🇧🇷', nameEn: 'Portuguese' },
  { id: 'ru', label: 'Русский', flag: '🇷🇺', nameEn: 'Russian' },
  { id: 'es', label: 'Español', flag: '🇪🇸', nameEn: 'Spanish' },
  { id: 'tr', label: 'Türkçe', flag: '🇹🇷', nameEn: 'Turkish' },
] as const;

export type AvailableLang = (typeof AVAILABLE_LANGS)[number];
export type LangId = AvailableLang['id'];
export type LanguagePreference = 'auto' | LangId;

export const DEFAULT_LANG: LangId = 'en';

/** Languages in select order (A–Z by English name). */
export const AVAILABLE_LANGS_SORTED: readonly AvailableLang[] = [...AVAILABLE_LANGS].sort((a, b) =>
  a.nameEn.localeCompare(b.nameEn, 'en', { sensitivity: 'base' })
);

/** Languages that require right-to-left document direction. */
export const RTL_LANGS: ReadonlySet<LangId> = new Set(['ar']);

export function isLangId(value: string): value is LangId {
  return AVAILABLE_LANGS.some(lang => lang.id === value);
}

export function isRtlLang(lang: LangId): boolean {
  return RTL_LANGS.has(lang);
}

/** Label shown in the language selector (flag + native name). */
export function langSelectLabel(lang: Pick<AvailableLang, 'flag' | 'label'>): string {
  return `${lang.flag} ${lang.label}`;
}
