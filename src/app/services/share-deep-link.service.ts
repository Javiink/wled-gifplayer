import { Injectable, inject } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { TranslocoService } from '@jsverse/transloco';
import { filter, firstValueFrom } from 'rxjs';
import { GifFile } from '../models/gif.model';
import {
  PLAYLIST_DURATION_OPTIONS,
  Playlist,
  PlaylistShareV1
} from '../models/playlist.model';
import { GifService } from './gif.service';
import { ModalService } from './modal.service';
import { HtmlModalContentComponent } from '../components/html-modal-content-component';

/**
 * Coordinates share deep-links ↔ modals.
 * GIF: /gif/:id (stem without extension — avoids static .gif 404 on cold load).
 * Playlist: /playlist/share#{base64url(JSON PlaylistShareV1)}
 */
@Injectable({ providedIn: 'root' })
export class ShareDeepLinkService {
  private openKey: string | null = null;
  private opening = false;
  private readonly t = inject(TranslocoService);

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

  playlistShareUrl(playlist: Playlist): string {
    const payload: PlaylistShareV1 = {
      v: 1,
      name: playlist.name,
      randomize: playlist.randomize,
      durationSeconds: playlist.durationSeconds,
      gifs: playlist.gifs.map(g => g.file)
    };
    const encoded = this.encodeBase64Url(JSON.stringify(payload));
    return `${window.location.origin}/playlist/share#${encoded}`;
  }

  /** Open the import modal with a draft playlist (share link or "save as playlist"). */
  async openPlaylistImport(draft: Playlist): Promise<void> {
    const { EditPlaylistModalComponent } = await import(
      '../components/edit-playlist-modal.component'
    );
    await this.modal.open(EditPlaylistModalComponent, {
      mode: 'import',
      draft
    });
  }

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
    const url = this.router.url;
    if (this.pathIsPlaylistShare(url)) {
      await this.syncPlaylistShare();
      return;
    }

    const match = url.match(/^\/gif\/([^/?#]+)/);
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
          html: `<p class="mx-3">${this.t.translate('share.gifNotFound')}</p>`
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

  private pathIsPlaylistShare(url: string): boolean {
    const path = url.split('?')[0].split('#')[0];
    return path === '/playlist/share';
  }

  private async syncPlaylistShare(): Promise<void> {
    if (!this.pathIsPlaylistShare(this.router.url)) {
      return;
    }

    const hash = window.location.hash.replace(/^#/, '');
    const key = `playlist:${hash || 'empty'}`;
    if (this.openKey === key || this.opening) {
      return;
    }

    this.opening = true;
    this.openKey = key;
    try {
      const draft = this.decodePlaylistShare(hash);
      if (!draft) {
        await this.modal.open(HtmlModalContentComponent, {
          html: `<p class="mx-3">${this.t.translate('share.invalidPlaylistLink')}</p>`
        });
        await this.clearShareUrlIfNeeded();
        return;
      }

      await this.openPlaylistImport(draft);
      await this.clearShareUrlIfNeeded();
    } finally {
      this.opening = false;
      if (this.openKey === key) {
        this.openKey = null;
      }
    }
  }

  private decodePlaylistShare(hash: string): Playlist | null {
    if (!hash) return null;
    try {
      const json = this.decodeBase64Url(hash);
      const data = JSON.parse(json) as Partial<PlaylistShareV1>;
      if (data.v !== 1 || typeof data.name !== 'string' || !Array.isArray(data.gifs)) {
        return null;
      }

      const durationSeconds = this.clampDuration(
        typeof data.durationSeconds === 'number' ? data.durationSeconds : 5
      );
      const gifs: GifFile[] = [];
      const seen = new Set<string>();
      for (const entry of data.gifs) {
        const file = typeof entry === 'string' ? entry : null;
        if (!file || seen.has(file)) continue;
        seen.add(file);
        const cached = this.gifService.findGifById(file);
        gifs.push(cached ?? { file, date: 0 });
      }

      return {
        id: '',
        name: data.name.trim() || this.t.translate('playlist.importedName'),
        randomize: !!data.randomize,
        durationSeconds,
        gifs
      };
    } catch {
      return null;
    }
  }

  private clampDuration(value: number): number {
    const options = PLAYLIST_DURATION_OPTIONS as readonly number[];
    return options.includes(value) ? value : 5;
  }

  private encodeBase64Url(text: string): string {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  private decodeBase64Url(encoded: string): string {
    const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const base64 = padded + '='.repeat(padLen);
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }

  private clearShareUrlIfNeeded(): Promise<boolean> {
    const path = this.router.url.split('?')[0].split('#')[0];
    if (!path.startsWith('/gif/') && path !== '/playlist/share') {
      return Promise.resolve(true);
    }
    return this.router.navigateByUrl('/');
  }
}
