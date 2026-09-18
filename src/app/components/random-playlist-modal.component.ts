import { Component, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoService } from '@jsverse/transloco';
import { TPipe } from '../i18n/t.pipe';
import { GifFile } from '../models/gif.model';
import {
  MAX_PLAYLIST_GIFS,
  PLAYLIST_DURATION_OPTIONS,
  Playlist
} from '../models/playlist.model';
import { FavoritesService } from '../services/favorites.service';
import { GifService } from '../services/gif.service';
import { RandomPlaylistService } from '../services/random-playlist.service';
import { ShareDeepLinkService } from '../services/share-deep-link.service';
import { WledService } from '../services/wled.service';
import { GifItemComponent } from './gif-item.component';

export type RandomPlaylistSource = 'favorites' | 'all';

@Component({
  selector: 'app-random-playlist-modal',
  standalone: true,
  imports: [FormsModule, GifItemComponent, TPipe],
  template: `
    <div class="flex flex-col w-64 max-h-[90vh] sm:w-96 md:w-2xl">
      <p class="mb-4 text-xl pr-6">
        <i class="fas fa-wand-magic-sparkles"></i>
        {{ titleKey | t }}
      </p>

      <div class="flex flex-col sm:flex-row gap-3 mb-4">
        <div class="flex-1 min-w-0">
          <label class="block mb-1" for="random-playlist-count">{{ 'playlist.randomCount' | t }}</label>
          <div class="flex items-stretch overflow-hidden rounded-lg border border-cyan-700 bg-cyan-900">
            <button
              type="button"
              (click)="adjustCount(-1)"
              [disabled]="count <= 1"
              class="shrink-0 px-3 text-cyan-200 hover:bg-cyan-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              [attr.aria-label]="'playlist.randomCountDecrease' | t">
              <i class="fas fa-minus"></i>
            </button>
            <input
              id="random-playlist-count"
              type="number"
              min="1"
              [max]="maxCount"
              [ngModel]="count"
              (ngModelChange)="onCountChange($event)"
              class="count-input min-w-0 flex-1 border-x border-cyan-700 bg-transparent px-2 py-2 text-center outline-none">
            <button
              type="button"
              (click)="adjustCount(1)"
              [disabled]="count >= maxCount"
              class="shrink-0 px-3 text-cyan-200 hover:bg-cyan-800 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              [attr.aria-label]="'playlist.randomCountIncrease' | t">
              <i class="fas fa-plus"></i>
            </button>
          </div>
        </div>
        <div class="flex-1 min-w-0">
          <label class="block mb-1" for="random-playlist-duration">{{ 'playlist.duration' | t }}</label>
          <select
            id="random-playlist-duration"
            [(ngModel)]="durationSeconds"
            class="w-full bg-cyan-900 border border-cyan-700 p-2 rounded-lg">
            @for (d of durationOptions; track d) {
              <option [ngValue]="d">{{ 'playlist.seconds' | t: { count: d } }}</option>
            }
          </select>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 mb-4">
        <button
          type="button"
          (click)="regenerate()"
          class="flex-1 min-w-28 border border-cyan-600 text-cyan-200 hover:bg-cyan-900/60 px-3 py-2 rounded cursor-pointer">
          <i class="fas fa-shuffle"></i> {{ 'playlist.randomRegenerate' | t }}
        </button>
        <button
          type="button"
          (click)="play()"
          [disabled]="gifs.length === 0"
          class="flex-1 min-w-28 bg-cyan-500 shadow-lg shadow-cyan-500/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          <i class="fas fa-play"></i> {{ 'playback.play' | t }}
        </button>
        <button
          type="button"
          (click)="saveAsPlaylist()"
          [disabled]="gifs.length === 0"
          class="flex-1 min-w-28 border border-lime-500/60 text-lime-300 hover:bg-lime-950/40 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
          <i class="fas fa-save"></i> {{ 'playlist.randomSaveAs' | t }}
        </button>
      </div>

      <div class="overflow-y-auto px-4 pb-7 pt-1 -mx-2.5 min-h-0">
        <p class="mb-2 text-sm text-cyan-300">
          {{ 'playlist.gifsCount' | t: { count: gifs.length } }}
        </p>
        @if (gifs.length === 0) {
          <p class="text-sm text-cyan-400/70">{{ 'playlist.emptyGifs' | t }}</p>
        } @else {
          <div class="grid gap-4 gif-grid">
            @for (gif of gifs; track gif.file) {
              <app-gif-item
                [gif]="gif"
                [showFavorite]="false"
                [showPlaylistPicker]="false"
                [showRemove]="canReplace"
                (remove)="removeGif($event)">
              </app-gif-item>
            }
          </div>
        }
      </div>
    </div>
  `,
  styles: `
    .count-input {
      -moz-appearance: textfield;
    }
    .count-input::-webkit-outer-spin-button,
    .count-input::-webkit-inner-spin-button {
      -webkit-appearance: none;
      margin: 0;
    }
  `
})
export class RandomPlaylistModalComponent implements OnInit {
  /** Set by ModalService: which section pool to sample from. */
  source: RandomPlaylistSource = 'all';
  close!: (result?: void) => void;

  gifs: GifFile[] = [];
  count = 0;
  durationSeconds = 5;
  maxCount = MAX_PLAYLIST_GIFS;
  canReplace = false;

  readonly durationOptions = PLAYLIST_DURATION_OPTIONS;

  constructor(
    private randomPlaylist: RandomPlaylistService,
    private favorites: FavoritesService,
    private gifService: GifService,
    private wledService: WledService,
    private shareDeepLink: ShareDeepLinkService,
    private t: TranslocoService
  ) {}

  get titleKey(): string {
    return this.source === 'favorites'
      ? 'playlist.randomFavoritesTitle'
      : 'playlist.randomAllTitle';
  }

  ngOnInit(): void {
    const pool = this.getPool();
    this.maxCount = Math.min(pool.length, MAX_PLAYLIST_GIFS);
    this.count = this.randomPlaylist.defaultCount(pool.length);
    this.gifs = this.randomPlaylist.regenerate(pool, this.count);
    this.syncCanReplace();
  }

  onCountChange(raw: number | string): void {
    const parsed = typeof raw === 'number' ? raw : parseInt(String(raw), 10);
    if (!Number.isFinite(parsed)) return;
    const next = Math.min(Math.max(1, Math.floor(parsed)), this.maxCount || 1);
    this.count = next;
    this.gifs = this.randomPlaylist.resize(this.gifs, this.getPool(), this.count);
    // Keep the input in sync if the pool capped the value.
    if (this.gifs.length !== this.count) {
      this.count = this.gifs.length;
    }
    this.syncCanReplace();
  }

  adjustCount(delta: number): void {
    this.onCountChange(this.count + delta);
  }

  removeGif(gif: GifFile): void {
    const next = this.randomPlaylist.replace(this.gifs, this.getPool(), gif.file);
    this.gifs = next;
    this.syncCanReplace();
  }

  regenerate(): void {
    this.gifs = this.randomPlaylist.regenerate(this.getPool(), this.count);
    this.count = this.gifs.length;
    this.syncCanReplace();
  }

  play(): void {
    if (this.gifs.length === 0) return;
    this.wledService.playPlaylist(this.toDraft()).subscribe();
  }

  async saveAsPlaylist(): Promise<void> {
    if (this.gifs.length === 0) return;
    const draft = this.toDraft();
    this.close?.();
    await this.shareDeepLink.openPlaylistImport(draft);
  }

  private getPool(): GifFile[] {
    if (this.source === 'favorites') {
      return this.favorites.getFavorites();
    }
    return this.gifService.gifsCache;
  }

  private syncCanReplace(): void {
    const pool = this.getPool();
    const have = new Set(this.gifs.map(g => g.file));
    this.canReplace = pool.some(g => g?.file && !have.has(g.file));
  }

  private toDraft(): Playlist {
    const nameKey = this.source === 'favorites'
      ? 'playlist.randomFavoritesName'
      : 'playlist.randomAllName';
    return {
      id: '',
      name: this.t.translate(nameKey),
      randomize: false,
      durationSeconds: this.durationSeconds,
      gifs: [...this.gifs]
    };
  }
}
