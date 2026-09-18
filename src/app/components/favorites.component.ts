import { Component } from '@angular/core';
import { GifService } from '../services/gif.service';
import { FavoritesService } from '../services/favorites.service';
import { ModalService } from '../services/modal.service';
import { AsyncPipe, NgIf, } from '@angular/common';
import { TPipe } from '../i18n/t.pipe';
import { GifItemComponent } from './gif-item.component';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-favorites',
  standalone: true,
  imports: [NgIf, AsyncPipe, TPipe, GifItemComponent, TooltipDirective],
  template: `
    <ng-container *ngIf="favoritesService.favorites$ | async as favorites">
      @if (favorites.length > 0) {
        <div class="mb-6">
          <div class="mb-2 flex items-center gap-2">
            <h2 class="text-xl font-semibold min-w-0">
              <i class="fas fa-heart text-red-600"></i> {{ 'nav.favorites' | t }}
            </h2>
            <button
              type="button"
              (click)="openRandomPlaylist()"
              [appTooltip]="'playlist.randomButton' | t"
              [attr.aria-label]="'playlist.randomButton' | t"
              class="shrink-0 inline-flex items-center justify-center rounded p-1.5
                 cursor-pointer transition-colors
                 bg-cyan-800 hover:bg-cyan-700 ring-1 ring-cyan-600/70 text-cyan-100
                 disabled:opacity-50 disabled:cursor-not-allowed
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
              <i class="fas fa-wand-magic-sparkles text-sm" aria-hidden="true"></i>
            </button>
          </div>
          <div class="grid gap-4 gif-grid">
            @for (gif of favorites; track gif.file) {
              <app-gif-item [gif]="gif"></app-gif-item>
            }
          </div>
        </div>
      }
    </ng-container>
  `
})
export class FavoritesComponent {
  constructor(
    public favoritesService: FavoritesService,
    protected gifService: GifService,
    private modal: ModalService
  ) { }

  async openRandomPlaylist(): Promise<void> {
    const { RandomPlaylistModalComponent } = await import('./random-playlist-modal.component');
    await this.modal.open(RandomPlaylistModalComponent, { source: 'favorites' });
  }
}
