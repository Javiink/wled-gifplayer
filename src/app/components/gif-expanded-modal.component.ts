import {
  Component,
  ElementRef,
  HostListener,
  Input,
  ViewChild
} from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { GifFile } from '../models/gif.model';
import { MAX_PLAYLIST_GIFS, Playlist } from '../models/playlist.model';
import { FavoritesService } from '../services/favorites.service';
import { PlaylistService } from '../services/playlist.service';
import { ModalService } from '../services/modal.service';
import { ShareDeepLinkService } from '../services/share-deep-link.service';
import { GifService } from '../services/gif.service';
import { GifItemComponent } from './gif-item.component';
import { CreatePlaylistModalComponent } from './create-playlist-modal.component';
import { HtmlModalContentComponent } from './html-modal-content-component';
import { TooltipDirective } from './tooltip/tooltip.directive';

function formatByteSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
@Component({
  selector: 'app-gif-expanded-modal',
  standalone: true,
  imports: [GifItemComponent, AsyncPipe, TooltipDirective],
  template: `
    <div class="flex flex-col items-center gap-4 w-full mt-3 min-w-48 sm:min-w-60">
      <div class="w-full min-w-48 max-w-full sm:max-w-60">
        <app-gif-item
          [gif]="gif"
          [expandOnImageClick]="false"
        />
      </div>

      <p class="text-center text-lg text-cyan-100 break-all px-1">
        {{ displayName }}
        @if (fileSizeLabel) {
          <span class="italic text-cyan-600 text-base whitespace-nowrap"> ({{ fileSizeLabel }})</span>
        }
      </p>

      <div class="flex flex-col gap-2 w-full">
        <button
          type="button"
          (click)="toggleFavorite()"
          class="w-full bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer">
          <i class="fas fa-heart mr-1" [class.text-red-700]="isFavorite"></i>
          {{ isFavorite ? 'Remove from favorites' : 'Add to favorites' }}
        </button>

        <div class="relative w-full" #playlistPickerRef>
          <button
            type="button"
            (click)="togglePlaylistMenu($event)"
            class="w-full bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer">
            <i class="fas fa-list-ul mr-1"></i>
            Add to playlist
          </button>
          @if (playlistMenuOpen) {
            <div
              class="absolute left-0 right-0 top-full mt-1 z-[300] bg-cyan-950 border border-cyan-700 rounded-lg shadow-lg py-1 text-sm text-left">
              @if (playlistService.playlists$ | async; as playlists) {
                @if (playlists.length === 0) {
                  <p class="px-3 py-1 text-cyan-400/70 text-xs">No playlists yet</p>
                }
                @for (pl of playlists; track pl.id) {
                  <button
                    type="button"
                    (click)="addToPlaylist(pl.id, $event)"
                    class="w-full px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer truncate disabled:opacity-40 disabled:cursor-not-allowed"
                    [class.text-cyan-400]="isGifInPlaylist(pl.id)"
                    [disabled]="!isGifInPlaylist(pl.id) && playlistService.isPlaylistFull(pl.id)"
                    [appTooltip]="!isGifInPlaylist(pl.id) && playlistService.isPlaylistFull(pl.id) ? 'Playlist is full' : ''">
                    {{ pl.name }}
                    @if (isGifInPlaylist(pl.id)) {
                      <i class="fas fa-check ml-1 text-xs"></i>
                    }
                  </button>
                }
              }
              <div class="border-t border-cyan-800 my-1"></div>
              <button
                type="button"
                (click)="openCreatePlaylist($event)"
                class="w-full px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer text-cyan-300">
                <i class="fas fa-plus mr-1"></i> Create new playlist
              </button>
            </div>
          }
        </div>

        <button
          type="button"
          (click)="share()"
          class="w-full bg-cyan-700 shadow-lg shadow-cyan-700/40 px-4 py-2 rounded cursor-pointer">
          <i class="fas fa-share-nodes mr-1"></i>
          {{ shareLabel }}
        </button>
      </div>
    </div>
  `
})
export class GifExpandedModalComponent {
  private _gif!: GifFile;

  @Input({ required: true })
  set gif(value: GifFile) {
    this._gif = value;
    void this.loadFileSize();
  }
  get gif(): GifFile {
    return this._gif;
  }

  close!: (result?: unknown) => void;

  @ViewChild('playlistPickerRef') playlistPickerRef?: ElementRef<HTMLElement>;

  playlistMenuOpen = false;
  shareLabel = 'Share';
  fileSizeLabel = '';
  private shareResetTimer?: ReturnType<typeof setTimeout>;

  constructor(
    public favoritesService: FavoritesService,
    public playlistService: PlaylistService,
    private modal: ModalService,
    private shareDeepLink: ShareDeepLinkService,
    private gifService: GifService
  ) {}

  get displayName(): string {
    return this.gif.file.replace(/\.[^.]+$/, '');
  }

  private async loadFileSize(): Promise<void> {
    const bytes = await this.gifService.getGifByteSize(this.gif.file);
    this.fileSizeLabel = formatByteSize(bytes);
  }

  get isFavorite(): boolean {
    return this.favoritesService.isFavorite(this.gif);
  }

  toggleFavorite(): void {
    this.favoritesService.toggleFavorite(this.gif);
  }

  isGifInPlaylist(playlistId: string): boolean {
    return this.playlistService.isGifInPlaylist(playlistId, this.gif);
  }

  togglePlaylistMenu(event: Event): void {
    event.stopPropagation();
    this.playlistMenuOpen = !this.playlistMenuOpen;
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.playlistMenuOpen) return;
    const picker = this.playlistPickerRef?.nativeElement;
    if (picker && !picker.contains(event.target as Node)) {
      this.playlistMenuOpen = false;
    }
  }

  addToPlaylist(playlistId: string, event: Event): void {
    event.stopPropagation();
    const result = this.playlistService.addGif(playlistId, this.gif);
    if (result === 'full') {
      this.showPlaylistFullWarning();
    }
    this.playlistMenuOpen = false;
  }

  async openCreatePlaylist(event: Event): Promise<void> {
    event.stopPropagation();
    this.playlistMenuOpen = false;
    const created = await this.modal.open<CreatePlaylistModalComponent, Playlist | undefined>(
      CreatePlaylistModalComponent
    );
    if (created) {
      const result = this.playlistService.addGif(created.id, this.gif);
      if (result === 'full') {
        this.showPlaylistFullWarning();
      }
    }
  }

  async share(): Promise<void> {
    const url = this.shareDeepLink.gifShareUrl(this.gif.file);
    try {
      await navigator.clipboard.writeText(url);
      this.shareLabel = 'Copied!';
      if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      this.shareResetTimer = setTimeout(() => {
        this.shareLabel = 'Share';
      }, 2000);
    } catch {
      this.shareLabel = 'Copy failed';
      if (this.shareResetTimer) clearTimeout(this.shareResetTimer);
      this.shareResetTimer = setTimeout(() => {
        this.shareLabel = 'Share';
      }, 2000);
    }
  }

  private showPlaylistFullWarning(): void {
    this.modal.open(HtmlModalContentComponent, {
      html: `<p class="mx-3">This playlist already has the maximum of <strong>${MAX_PLAYLIST_GIFS}</strong> GIFs.</p>`
    });
  }
}
