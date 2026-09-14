import { Injectable, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { firstValueFrom } from 'rxjs';
import {
  AVAILABLE_LANGS_SORTED,
  DEFAULT_LANG,
  isLangId,
  isRtlLang,
  LangId,
  LanguagePreference
} from './available-langs';

const STORAGE_KEY = 'languagePreference';

@Injectable({ providedIn: 'root' })
export class LanguagePreferenceService {
  private readonly t = inject(TranslocoService);
  readonly availableLangs = AVAILABLE_LANGS_SORTED;

  /** Apply stored preference (or Auto) at startup and whenever preference changes. */
  init(): Promise<unknown> {
    return this.applyResolvedLang();
  }

  getPreference(): LanguagePreference {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw === 'auto' || raw === null || raw === '') {
      return 'auto';
    }
    if (isLangId(raw)) {
      return raw;
    }
    return 'auto';
  }

  setPreference(preference: LanguagePreference): void {
    localStorage.setItem(STORAGE_KEY, preference);
    void this.applyResolvedLang();
  }

  resolveActiveLang(): LangId {
    const preference = this.getPreference();
    if (preference !== 'auto' && isLangId(preference)) {
      return preference;
    }
    return this.matchBrowserLang() ?? DEFAULT_LANG;
  }

  private matchBrowserLang(): LangId | null {
    const candidates = navigator.languages?.length
      ? [...navigator.languages]
      : [navigator.language].filter(Boolean);

    for (const tag of candidates) {
      const primary = tag.toLowerCase().split('-')[0];
      if (isLangId(primary)) {
        return primary;
      }
    }
    return null;
  }

  private async applyResolvedLang(): Promise<void> {
    const lang = this.resolveActiveLang();
    await firstValueFrom(this.t.load(lang));
    this.t.setActiveLang(lang);
    document.documentElement.lang = lang;
    document.documentElement.dir = isRtlLang(lang) ? 'rtl' : 'ltr';
  }
}
