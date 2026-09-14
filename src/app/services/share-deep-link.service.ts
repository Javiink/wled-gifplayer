import { Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { filter, firstValueFrom } from 'rxjs';
import { GifFile } from '../models/gif.model';
import { GifService } from './gif.service';
import { ModalService } from './modal.service';
import { HtmlModalContentComponent } from '../components/html-modal-content-component';

/**
 * Coordinates share deep-links ↔ modals.
 * GIF: /gif/:id (stem without extension — avoids static .gif 404 on cold load).
 * Playlist share can plug in later as a sibling route.
 */
@Injectable({ providedIn: 'root' })
export class ShareDeepLinkService {
  private openKey: string | null = null;
  private opening = false;

  constructor(
    private router: Router,
    private modal: ModalService,
    private gifService: GifService
  ) {
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => {
        void this.syncFromUrl();
      });
  }

  /** Path segment for /gif/:id — no file extension (SPA hosts treat .gif as a static asset). */
  gifRouteId(filename: string): string {
    return filename.replace(/\.[^.]+$/, '');
  }

  gifShareUrl(filename: string): string {
    return `${window.location.origin}/gif/${encodeURIComponent(this.gifRouteId(filename))}`;
  }

  // Futuro: playlistShareUrl(id: string): string

  private resolveGif(routeSegment: string): GifFile | undefined {
    const decoded = decodeURIComponent(routeSegment);
    const byExact = this.gifService.findGifById(decoded);
    if (byExact) return byExact;

    const stem = decoded.replace(/\.[^.]+$/, '');
    const withGif = `${stem}.gif`;
    const byGif = this.gifService.findGifById(withGif);
    if (byGif) return byGif;

    return this.gifService.gifsCache.find(
      g => g.file.replace(/\.[^.]+$/, '') === stem
    );
  }

  private async syncFromUrl(): Promise<void> {
    const match = this.router.url.match(/^\/gif\/([^/?#]+)/);
    if (!match) {
      this.openKey = null;
      return;
    }

    const segment = match[1];
    const key = `gif:${decodeURIComponent(segment)}`;
    if (this.openKey === key || this.opening) {
      return;
    }

    this.opening = true;
    this.openKey = key;
    try {
      if (this.gifService.getTotalGifCount() === 0) {
        await firstValueFrom(this.gifService.loadAllGifs());
      }

      const gif = this.resolveGif(segment);
      if (!gif) {
        await this.modal.open(HtmlModalContentComponent, {
          html: `<p class="mx-3">GIF not found.</p>`
        });
        await this.clearShareUrlIfNeeded();
        return;
      }

      const { GifExpandedModalComponent } = await import(
        '../components/gif-expanded-modal.component'
      );
      await this.modal.open(GifExpandedModalComponent, { gif });
      await this.clearShareUrlIfNeeded();
    } finally {
      this.opening = false;
      if (this.openKey === key) {
        this.openKey = null;
      }
    }
  }

  private clearShareUrlIfNeeded(): Promise<boolean> {
    if (!this.router.url.match(/^\/gif\//)) {
      return Promise.resolve(true);
    }
    return this.router.navigateByUrl('/');
  }
}
