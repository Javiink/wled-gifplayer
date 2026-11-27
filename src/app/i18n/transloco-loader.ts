import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Translation, TranslocoLoader } from '@jsverse/transloco';
import { Observable } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class TranslocoHttpLoader implements TranslocoLoader {
  private readonly http = inject(HttpClient);
  private readonly document = inject(DOCUMENT);

  getTranslation(lang: string): Observable<Translation> {
    // Resolve against <base href> so GitHub Pages (/wled-gifplayer/) and root hosts both work.
    const url = new URL(`i18n/${lang}.json`, this.document.baseURI).toString();
    return this.http.get<Translation>(url);
  }
}
