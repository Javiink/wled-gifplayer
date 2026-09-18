import { Component } from '@angular/core';
import { GifFile } from '../models/gif.model';
import { GifService } from '../services/gif.service';
import { FavoritesService } from '../services/favorites.service';
import { ModalService } from '../services/modal.service';
import { WledService } from '../services/wled.service';
import { AsyncPipe, NgIf, } from '@angular/common';
import { TPipe } from '../i18n/t.pipe';
import { GifItemComponent } from './gif-item.component';
import { SectionActionsMenuComponent } from './section-actions-menu.component';

@Component({
  selector: 'app-favorites',
  standalone: true,
  imports: [NgIf, AsyncPipe, TPipe, GifItemComponent, SectionActionsMenuComponent],
  template: `
    <ng-container *ngIf="favoritesService.favorites$ | async as favorites">
      @if (favorites.length > 0) {
        <div class="mb-6">
          <div class="mb-2 flex items-center gap-2">
            <h2 class="text-xl font-semibold min-w-0">
              <i class="fas fa-heart text-red-600"></i> {{ 'nav.favorites' | t }}
            </h2>
            <app-section-actions-menu
              (playRandom)="playRandom(favorites)"
              (randomPlaylist)="openRandomPlaylist()"
            />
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
    private wledService: WledService,
    private modal: ModalService
  ) { }

  playRandom(gifs: GifFile[]): void {
    if (!gifs.length) {
      return;
    }
    const gif = gifs[Math.floor(Math.random() * gifs.length)];
    this.wledService.playGif(gif.file).subscribe();
  }

  async openRandomPlaylist(): Promise<void> {
    const { RandomPlaylistModalComponent } = await import('./random-playlist-modal.component');
    await this.modal.open(RandomPlaylistModalComponent, { source: 'favorites' });
  }
}
