import { Component, OnDestroy, OnInit } from '@angular/core';
import { Subscription } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { TPipe } from '../i18n/t.pipe';
import { GifFile } from '../models/gif.model';
import { Playlist } from '../models/playlist.model';
import { PlaylistService } from '../services/playlist.service';
import { ShareDeepLinkService } from '../services/share-deep-link.service';
import { GifItemComponent } from './gif-item.component';
import { PlaylistParamsFormComponent } from './playlist-params-form.component';

export type EditPlaylistMode = 'edit' | 'import';

@Component({
  selector: 'app-edit-playlist-modal',
  standalone: true,
  imports: [GifItemComponent, PlaylistParamsFormComponent, TPipe],
  template: `
    @if (playlist) {
      <div class="flex flex-col w-64 max-h-[90vh] sm:w-96 md:w-2xl">
        <div class="mb-4 flex items-center gap-3 pr-6">
          <p class="text-xl flex-1 min-w-0">
            @if (isImport) {
              <i class="fas fa-file-import"></i> {{ 'playlist.import' | t }}
            } @else {
              <i class="fas fa-pencil"></i> {{ 'playlist.edit' | t }}
            }
          </p>
          @if (!isImport) {
            <button
              type="button"
              (click)="share()"
              class="shrink-0
               text-cyan-300 hover:text-cyan-100 cursor-pointer opacity-70 hover:opacity-100"
              [attr.aria-label]="shareLabel">
              <i class="fas fa-share-nodes mr-1"></i>{{ shareLabel }}
            </button>
          }
        </div>

        <!-- Top: preview + form -->
        <div class="flex flex-col sm:flex-row gap-4 sm:items-stretch mb-5">
          <!-- Explicit size required: gif-item content is absolutely positioned (no intrinsic size). -->
          <div class="preview-slot mx-auto sm:mx-0 hidden md:block md:size-48 shrink-0 self-center">
            <app-gif-item
              class="block size-full"
              mode="playlist"
              [playlist]="playlist"
              [gif]="previewGif"
              [showFavorite]="false"
              [showPlaylistPicker]="false"
              [showEdit]="false">
            </app-gif-item>
          </div>

          <div class="flex-1 min-w-0 flex flex-col gap-3 justify-between">
            <app-playlist-params-form
              [idPrefix]="isImport ? 'import-playlist' : 'edit-playlist'"
              spacingClass="space-y-3"
              [name]="name"
              [randomize]="randomize"
              [durationSeconds]="durationSeconds"
              (nameChange)="onNameChange($event)"
              (randomizeChange)="onRandomizeChange($event)"
              (durationSecondsChange)="onDurationChange($event)"
              (nameBlur)="onNameBlur()">
            </app-playlist-params-form>

            @if (isImport) {
              <button
                type="button"
                (click)="importPlaylist()"
                class="w-full bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer">
                <i class="fas fa-file-import"></i> {{ 'playlist.importAction' | t }}
              </button>
            } @else {
              <button
                type="button"
                (click)="deletePlaylist()"
                class="w-full border border-red-500/60 text-red-400 hover:bg-red-950/50 px-4 py-2 rounded cursor-pointer">
                <i class="fas fa-trash"></i> {{ 'playlist.delete' | t }}
              </button>
            }
          </div>
        </div>

        <!-- Bottom: GIF grid -->
        <div class="overflow-y-auto px-5 pb-7 pt-1 -mx-5">
          <p class="mb-2 text-sm text-cyan-300">
            {{ 'playlist.gifsCount' | t: { count: playlist.gifs.length } }}
          </p>
          @if (playlist.gifs.length === 0) {
            <p class="text-sm text-cyan-400/70">{{ 'playlist.emptyGifs' | t }}</p>
          } @else {
            <div class="">
              <div class="grid gap-4 gif-grid">
                @for (gif of playlist.gifs; track gif.file) {
                  <app-gif-item
                    [gif]="gif"
                    [showFavorite]="false"
                    [showPlaylistPicker]="false"
                    [showRemove]="true"
                    (remove)="removeGif($event)">
                  </app-gif-item>
                }
              </div>
            </div>
          }
        </div>
      </div>
    }
  `,
  styles: `
    :host ::ng-deep .preview-slot .gif-item {
      width: 100%;
      height: 100%;
    }
  `
})
export class EditPlaylistModalComponent implements OnInit, OnDestroy {
  /** Set by ModalService for edit mode. */
  playlistId?: string;
  /** Set by ModalService / ShareDeepLinkService. Defaults to edit. */
  mode: EditPlaylistMode = 'edit';
  /** Prefilled playlist for import mode (not yet persisted). */
  draft?: Playlist;
  close!: (result?: void) => void;

  playlist?: Playlist;
  name = '';
  randomize = false;
  durationSeconds = 5;
  previewGif: GifFile = { file: '', date: 0 };
  shareLabel = '';

  private sub?: Subscription;
  private shareResetTimer?: ReturnType<typeof setTimeout>;

  constructor(
    private playlistService: PlaylistService,
    private shareDeepLink: ShareDeepLinkService,
    private t: TranslocoService
  ) {
    this.shareLabel = this.t.translate('common.share');
  }

  get isImport(): boolean {
    return this.mode === 'import';
  }

  ngOnInit(): void {
    if (this.isImport) {
      if (!this.draft) {
        this.close?.();
        return;
      }
      this.applyLocalPlaylist({
        ...this.draft,
        id: this.draft.id || 'import-draft',
        gifs: [...this.draft.gifs]
      });
      return;
    }

    if (!this.playlistId) {
      this.close?.();
      return;
    }

    this.sub = this.playlistService.playlists$.subscribe(() => {
      const pl = this.playlistService.getById(this.playlistId!);
      if (!pl) {
        this.close?.();
        return;
      }
      this.playlist = pl;
      this.previewGif = pl.gifs[0] ?? { file: '', date: 0 };
      if (document.activeElement?.id !== 'edit-playlist-name') {
        this.name = pl.name;
      }
      this.randomize = pl.randomize;
      this.durationSeconds = pl.durationSeconds;
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
    if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
  }

  private applyLocalPlaylist(pl: Playlist): void {
    this.playlist = pl;
    this.previewGif = pl.gifs[0] ?? { file: '', date: 0 };
    this.name = pl.name;
    this.randomize = pl.randomize;
    this.durationSeconds = pl.durationSeconds;
  }

  /** Import: mutate draft in place. Edit: persist via PlaylistService. */
  private commitMeta(
    patch: Partial<Pick<Playlist, 'name' | 'randomize' | 'durationSeconds'>>
  ): void {
    if (this.isImport) {
      if (!this.playlist) return;
      Object.assign(this.playlist, patch);
      return;
    }
    if (this.playlistId) {
      this.playlistService.update(this.playlistId, patch);
    }
  }

  onNameChange(value: string): void {
    this.name = value;
    if (value.trim()) {
      this.commitMeta({ name: value.trim() });
    }
  }

  onNameBlur(): void {
    if (!this.name.trim() && this.playlist) {
      this.name = this.playlist.name;
    } else if (this.name.trim()) {
      this.commitMeta({ name: this.name.trim() });
    }
  }

  onRandomizeChange(value: boolean): void {
    this.randomize = value;
    this.commitMeta({ randomize: value });
  }

  onDurationChange(value: number): void {
    this.durationSeconds = value;
    this.commitMeta({ durationSeconds: value });
  }

  removeGif(gif: GifFile): void {
    if (this.isImport && this.playlist) {
      this.playlist = {
        ...this.playlist,
        gifs: this.playlist.gifs.filter(g => g.file !== gif.file)
      };
      this.previewGif = this.playlist.gifs[0] ?? { file: '', date: 0 };
      return;
    }
    if (this.playlistId) {
      this.playlistService.removeGif(this.playlistId, gif);
    }
  }

  deletePlaylist(): void {
    if (!this.playlistId) return;
    this.playlistService.delete(this.playlistId);
    this.close?.();
  }

  importPlaylist(): void {
    if (!this.playlist) return;
    const name = this.name.trim()
      || this.playlist.name
      || this.t.translate('playlist.importedName');
    this.playlistService.createWithGifs(
      {
        name,
        randomize: this.randomize,
        durationSeconds: this.durationSeconds
      },
      this.playlist.gifs
    );
    this.close?.();
  }

  async share(): Promise<void> {
    if (!this.playlist || this.isImport) return;
    const url = this.shareDeepLink.playlistShareUrl(this.playlist);
    try {
      await navigator.clipboard.writeText(url);
      this.shareLabel = this.t.translate('common.copied');
      if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      this.shareResetTimer = setTimeout(() => {
        this.shareLabel = this.t.translate('common.share');
      }, 2000);
    } catch {
      this.shareLabel = this.t.translate('common.copyFailed');
      if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      this.shareResetTimer = setTimeout(() => {
        this.shareLabel = this.t.translate('common.share');
      }, 2000);
    }
  }
}
