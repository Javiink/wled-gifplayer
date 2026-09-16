import {
  AfterViewInit,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  ViewChild
} from '@angular/core';
import { Router } from '@angular/router';
import { GifFile } from '../models/gif.model';
import { MAX_PLAYLIST_GIFS, Playlist } from '../models/playlist.model';
import { GifService } from '../services/gif.service';
import { WledService } from '../services/wled.service';
import { FavoritesService } from '../services/favorites.service';
import { GifProtectionService } from '../services/gif-protection.service';
import { PlaylistService } from '../services/playlist.service';
import { ModalService } from '../services/modal.service';
import { ViewportPresenceService } from '../services/viewport-presence.service';
import { ShareDeepLinkService } from '../services/share-deep-link.service';
import { CreatePlaylistModalComponent } from './create-playlist-modal.component';
import { HtmlModalContentComponent } from './html-modal-content-component';
import { AsyncPipe, NgClass } from '@angular/common';
import { TranslocoService } from '@jsverse/transloco';
import { TPipe } from '../i18n/t.pipe';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-gif-item',
  standalone: true,
  imports: [NgClass, AsyncPipe, TooltipDirective, TPipe],
  template: `
    <div
      tabindex="0"
      class="relative group aspect-square rounded-xs drop-shadow-xl drop-shadow-cyan-900 hover:ring-1 hover:ring-cyan-300 hover:drop-shadow-cyan-600 transition-shadow outline-none focus-visible:ring-1 focus-visible:ring-cyan-300 gif-item"
      [class.revealed]="mobileControlsVisible || playlistMenuOpen"
      [class.z-[200]]="playlistMenuOpen"
      (mouseleave)="onTileMouseLeave()">
      <div
        class="absolute inset-0 overflow-hidden rounded-xs"
        [class.cursor-pointer]="canExpand"
        (click)="onImageAreaClick($event)">
        @if (isNearViewport) {
          @if (mode === 'playlist' && !(playlist?.gifs?.length)) {
            <div class="size-full flex items-center justify-center bg-cyan-950 text-cyan-600">
              <i class="fas fa-list fa-2x"></i>
            </div>
          } @else if (previewUrl) {
            <img [src]="previewUrl" class="size-full gif" alt="">
          }
        }
        <div class="size-full absolute top-0 left-0 bg-black opacity-0 max-sm:group-[.revealed]:opacity-20 sm:group-hover:opacity-20 pointer-events-none"></div>
      </div>

      @if (showLock && isProtected()) {
        <button
          type="button"
          (click)="toggleLock($event)"
          [appTooltip]="'storageManager.unlock' | t"
          class="absolute left-1 top-1 z-10 opacity-90 hover:opacity-100 sm:text-base text-xl text-amber-300 text-shadow-sm text-shadow-black cursor-pointer">
          <i class="fas fa-lock"></i>
        </button>
      }

      <div
        class="absolute inset-0 p-1 transition-opacity pointer-events-none opacity-0 max-sm:group-[.revealed]:opacity-90 sm:group-hover:opacity-90 max-sm:group-[.revealed]:pointer-events-auto sm:group-hover:pointer-events-auto"
        [class.!opacity-90]="playlistMenuOpen"
        [class.!pointer-events-auto]="playlistMenuOpen">
        <div class="relative flex size-full items-center justify-center">
          <button
            (click)="onPlay(); $event.stopPropagation()"
            [disabled]="mode === 'playlist' && !(playlist?.gifs?.length)"
            class="opacity-40 hover:opacity-100 group-[.revealed]:opacity-100 text-white text-shadow-lg text-shadow-black cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed">
            <i class="fas fa-play fa-2x sm:text-5xl!"></i>
          </button>
          @if (showFavorite) {
            <button (click)="toggleFavorite(gif); $event.stopPropagation()" [appTooltip]="'gif.favorite' | t" class="absolute left-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
              <i [ngClass]="{'fas text-red-600': isFavorite(gif)}" [class.far]="!isFavorite(gif)" class="fa-heart"></i>
            </button>
          }
          @if (showLock && !isProtected()) {
            <button
              type="button"
              (click)="toggleLock($event)"
              [appTooltip]="'storageManager.lock' | t"
              class="absolute left-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
              <i class="fas fa-lock-open"></i>
            </button>
          }
          @if (showEdit && mode === 'playlist' && playlist) {
            <button
              (click)="openEditPlaylist($event)"
              [appTooltip]="'playlist.editTooltip' | t"
              class="absolute left-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
              <i class="fas fa-pencil"></i>
            </button>
          }
          @if (showRemove && !isProtected()) {
            <button
              (click)="onRemove($event)"
              [appTooltip]="removeTooltipKey | t"
              class="absolute right-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-red-400 text-shadow-sm text-shadow-black cursor-pointer">
              <i class="fas fa-trash"></i>
            </button>
          }
          @if (showPlaylistPicker) {
            <div class="absolute right-1 top-0" #playlistPickerRef>
              <button (click)="togglePlaylistMenu($event)" [appTooltip]="'playlist.addTo' | t" class="opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
                <i class="fas fa-list-ul"></i>
              </button>
              @if (playlistMenuOpen) {
                <div #playlistMenuRef class="absolute right-0 top-full mt-1 z-[300] min-w-40 max-w-52 bg-cyan-950 border border-cyan-700 rounded-lg shadow-lg py-1 text-sm text-left pointer-events-auto"
                  [style.transform]="playlistMenuShiftRight ? 'translateX(50%)' : null">
                  @if (playlistService.playlists$ | async; as playlists) {
                    @if (playlists.length === 0) {
                      <p class="px-3 py-1 text-cyan-400/70 text-xs">{{ 'playlist.noPlaylistsYet' | t }}</p>
                    }
                    @for (pl of playlists; track pl.id) {
                      <button
                        (click)="addToPlaylist(pl.id, $event)"
                        class="w-full px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer truncate disabled:opacity-40 disabled:cursor-not-allowed"
                        [class.text-cyan-400]="isGifInPlaylist(pl.id)"
                        [disabled]="!isGifInPlaylist(pl.id) && playlistService.isPlaylistFull(pl.id)"
                        [appTooltip]="!isGifInPlaylist(pl.id) && playlistService.isPlaylistFull(pl.id) ? ('playlist.full' | t) : ''">
                        {{ pl.name }}
                        @if (isGifInPlaylist(pl.id)) {
                          <i class="fas fa-check ml-1 text-xs"></i>
                        }
                      </button>
                    }
                  }
                  <div class="border-t border-cyan-800 my-1"></div>
                  <button (click)="openCreatePlaylist($event)" class="w-full px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer text-cyan-300">
                    <i class="fas fa-plus mr-1"></i> {{ 'playlist.createNew' | t }}
                  </button>
                </div>
              }
            </div>
          }
          @if (canExpand) {
            <button
              type="button"
              (click)="openExpanded($event)"
              [appTooltip]="'gif.more' | t"
              class="absolute right-1 bottom-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
              <i class="fas fa-ellipsis"></i>
            </button>
          }
        </div>
      </div>
    </div>
  `,
  styles: `
    .grid {
      grid-template-columns: repeat(auto-fill, minmax(96px, 1fr));
    }
  `
})
export class GifItemComponent implements OnInit, AfterViewInit, OnChanges, OnDestroy {
  @Input({ required: true }) gif!: GifFile;
  @Input() mode: 'gif' | 'playlist' = 'gif';
  @Input() playlist?: Playlist;
  @Input() showFavorite = true;
  @Input() showPlaylistPicker = true;
  @Input() showEdit = false;
  @Input() showRemove = false;
  /** When true, shows lock/unlock for hard-protect against device eviction. */
  @Input() showLock = false;
  /** i18n key for the remove (trash) tooltip. */
  @Input() removeTooltipKey = 'playlist.removeFrom';
  /** When false (e.g. inside expanded modal), free-space / expand icon do not navigate. */
  @Input() expandOnImageClick = true;
  @Output() remove = new EventEmitter<GifFile>();

  @ViewChild('playlistPickerRef') playlistPickerRef?: ElementRef<HTMLElement>;
  @ViewChild('playlistMenuRef') playlistMenuRef?: ElementRef<HTMLElement>;

  /** True when tile is in/near the viewport; controls whether the preview img is mounted. */
  isNearViewport = false;
  previewUrl = '';
  playlistMenuOpen = false;
  playlistMenuShiftRight = false;
  mobileControlsVisible = false;

  private previewUrls: string[] = [];
  private previewIndex = 0;
  private previewInterval?: ReturnType<typeof setInterval>;
  private lastPreviewKey = '';
  private observing = false;

  constructor(
    public gifService: GifService,
    private wledService: WledService,
    public favoritesService: FavoritesService,
    public playlistService: PlaylistService,
    private protection: GifProtectionService,
    private modal: ModalService,
    private router: Router,
    private shareDeepLink: ShareDeepLinkService,
    private elementRef: ElementRef<HTMLElement>,
    private viewportPresence: ViewportPresenceService,
    private t: TranslocoService
  ) {}

  get canExpand(): boolean {
    return this.expandOnImageClick && this.mode !== 'playlist';
  }

  ngOnInit(): void {
    this.setupPreview();
    // Expanded modal mounts off the grid observer path briefly; always show preview there.
    if (!this.expandOnImageClick) {
      this.isNearViewport = true;
    }
  }

  ngAfterViewInit(): void {
    this.viewportPresence.observe(this.elementRef.nativeElement, near => {
      if (this.isNearViewport === near) return;
      this.isNearViewport = near;
      this.syncPreviewPlayback();
    });
    this.observing = true;
  }

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['playlist'] || changes['gif'] || changes['mode']) {
      this.setupPreview();
      this.syncPreviewPlayback();
    }
  }

  ngOnDestroy(): void {
    if (this.observing) {
      this.viewportPresence.unobserve(this.elementRef.nativeElement);
      this.observing = false;
    }
    this.clearPreviewInterval();
  }

  private setupPreview(): void {
    if (this.mode === 'playlist') {
      const files = this.playlist?.gifs.map(g => g.file) ?? [];
      const key = `playlist:${files.join('|')}`;
      if (key === this.lastPreviewKey) return;
      this.lastPreviewKey = key;

      this.clearPreviewInterval();
      this.previewIndex = 0;
      this.previewUrls = [];
      this.previewUrl = '';

      if (!files.length) {
        return;
      }

      this.previewUrls = files.map(f => this.gifService.getGifUrl(f));
      this.previewUrl = this.previewUrls[0];
      return;
    }

    const key = `gif:${this.gif?.file ?? ''}`;
    if (key === this.lastPreviewKey) return;
    this.lastPreviewKey = key;
    this.clearPreviewInterval();
    this.previewUrls = [];
    this.previewIndex = 0;
    this.previewUrl = this.gifService.getGifUrl(this.gif.file);
  }

  /** Start/stop playlist rotation and keep a single active preview URL. */
  private syncPreviewPlayback(): void {
    this.clearPreviewInterval();

    if (!this.isNearViewport) {
      return;
    }

    if (this.mode === 'playlist' && this.previewUrls.length > 1) {
      this.previewUrl = this.previewUrls[this.previewIndex];
      this.previewInterval = setInterval(() => {
        this.previewIndex = (this.previewIndex + 1) % this.previewUrls.length;
        this.previewUrl = this.previewUrls[this.previewIndex];
        // Warm the next frame so rotation feels snappy without stacking imgs.
        const next = this.previewUrls[(this.previewIndex + 1) % this.previewUrls.length];
        const warm = new Image();
        warm.src = next;
      }, 1500);
    }
  }

  private clearPreviewInterval(): void {
    if (this.previewInterval) {
      clearInterval(this.previewInterval);
      this.previewInterval = undefined;
    }
  }

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.playlistMenuOpen) {
      this.updatePlaylistMenuPlacement();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const el = this.elementRef.nativeElement;
    if (this.playlistMenuOpen) {
      const picker = this.playlistPickerRef?.nativeElement;
      if (picker && !picker.contains(event.target as Node)) {
        this.closePlaylistMenu();
      }
    }
    if (this.mobileControlsVisible && !el.contains(event.target as Node)) {
      this.mobileControlsVisible = false;
    }
  }

  onTileMouseLeave(): void {
    this.closePlaylistMenu();
    this.mobileControlsVisible = false;
  }

  private closePlaylistMenu(): void {
    this.playlistMenuOpen = false;
    this.playlistMenuShiftRight = false;
  }

  isFavorite(gif: GifFile): boolean {
    return this.favoritesService.isFavorite(gif);
  }

  toggleFavorite(gif: GifFile): void {
    this.favoritesService.toggleFavorite(gif);
  }

  isProtected(): boolean {
    return this.protection.isProtected(this.gif?.file ?? '');
  }

  toggleLock(event: Event): void {
    event.stopPropagation();
    if (!this.gif?.file) {
      return;
    }
    this.protection.toggle(this.gif.file);
  }

  isGifInPlaylist(playlistId: string): boolean {
    return this.playlistService.isGifInPlaylist(playlistId, this.gif);
  }

  togglePlaylistMenu(event: Event): void {
    event.stopPropagation();
    this.playlistMenuOpen = !this.playlistMenuOpen;
    if (this.playlistMenuOpen) {
      setTimeout(() => this.updatePlaylistMenuPlacement(), 0);
    } else {
      this.playlistMenuShiftRight = false;
    }
  }

  private updatePlaylistMenuPlacement(): void {
    const menuEl = this.playlistMenuRef?.nativeElement;
    if (!menuEl) {
      this.playlistMenuShiftRight = false;
      return;
    }

    const rect = menuEl.getBoundingClientRect();
    this.playlistMenuShiftRight = rect.left < 0;
  }

  addToPlaylist(playlistId: string, event: Event): void {
    event.stopPropagation();
    const result = this.playlistService.addGif(playlistId, this.gif);
    if (result === 'full') {
      this.showPlaylistFullWarning();
    }
    this.closePlaylistMenu();
  }

  async openCreatePlaylist(event: Event): Promise<void> {
    event.stopPropagation();
    this.closePlaylistMenu();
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

  async openEditPlaylist(event: Event): Promise<void> {
    event.stopPropagation();
    if (!this.playlist) return;
    // Dynamic import avoids a circular dependency with EditPlaylistModalComponent.
    const { EditPlaylistModalComponent } = await import('./edit-playlist-modal.component');
    await this.modal.open(EditPlaylistModalComponent, { playlistId: this.playlist.id });
  }

  onRemove(event: Event): void {
    event.stopPropagation();
    this.remove.emit(this.gif);
  }

  private showPlaylistFullWarning(): void {
    const message = this.t.translate('playlist.fullWarning', { max: MAX_PLAYLIST_GIFS });
    this.modal.open(HtmlModalContentComponent, {
      html: `<p class="mx-3">${message}</p>`
    });
  }

  onImageAreaClick(event: Event): void {
    if (this.isMobileViewport()) {
      if (!this.mobileControlsVisible) {
        event.stopPropagation();
        this.mobileControlsVisible = true;
        return;
      }
      if (this.canExpand) {
        this.openExpanded();
      }
      return;
    }

    if (this.canExpand) {
      this.openExpanded();
    }
  }

  openExpanded(event?: Event): void {
    event?.stopPropagation();
    if (!this.canExpand) return;
    void this.router.navigate(['/gif', this.shareDeepLink.gifRouteId(this.gif.file)]);
  }

  private isMobileViewport(): boolean {
    return window.matchMedia('(max-width: 639px)').matches;
  }

  onPlay(): void {
    if (this.mode === 'playlist' && this.playlist) {
      if (!this.playlist.gifs.length) return;
      this.wledService.playPlaylist(this.playlist).subscribe();
    } else {
      this.wledService.playGif(this.gif.file).subscribe();
    }
    this.mobileControlsVisible = false;
  }
}
