import { ApplicationConfig, isDevMode, provideAppInitializer, provideZoneChangeDetection, inject } from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { provideHttpClient } from '@angular/common/http';
import { Directionality } from '@angular/cdk/bidi';
import { provideTransloco } from '@jsverse/transloco';

import { routes } from './app.routes';
import { AVAILABLE_LANGS, DEFAULT_LANG } from './i18n/available-langs';
import { AppDirectionality } from './i18n/app-directionality';
import { LanguagePreferenceService } from './i18n/language-preference.service';
import { TranslocoHttpLoader } from './i18n/transloco-loader';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(),
    { provide: Directionality, useClass: AppDirectionality },
    provideTransloco({
      config: {
        availableLangs: AVAILABLE_LANGS.map(lang => lang.id),
        defaultLang: DEFAULT_LANG,
        fallbackLang: DEFAULT_LANG,
        reRenderOnLangChange: true,
        prodMode: !isDevMode()
      },
      loader: TranslocoHttpLoader
    }),
    provideAppInitializer(() => inject(LanguagePreferenceService).init())
  ]
};
