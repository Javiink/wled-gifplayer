import { Component } from '@angular/core';
import { AsyncPipe } from '@angular/common';
import { TPipe } from '../i18n/t.pipe';
import { PlaylistService } from '../services/playlist.service';
import { GifItemComponent } from './gif-item.component';
import { GifFile } from '../models/gif.model';
import { Playlist } from '../models/playlist.model';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-playlists',
  standalone: true,
  imports: [AsyncPipe, TPipe, GifItemComponent, TooltipDirective],
  template: `
    @if (playlistService.playlists$ | async; as playlists) {
      @if (playlists.length > 0) {
        <div class="mb-6">
          <h2 class="text-xl font-semibold mb-2"><i class="fas fa-list text-lime-400"></i> {{ 'nav.playlists' | t }}</h2>
          <div class="grid gap-4 gif-grid">
            @for (pl of playlists; track pl.id) {
              <div class="flex flex-col">
                <app-gif-item
                  mode="playlist"
                  [playlist]="pl"
                  [gif]="getPreviewGif(pl)"
                  [showFavorite]="false"
                  [showPlaylistPicker]="false"
                  [showEdit]="true">
                </app-gif-item>
                <p class="text-center text-sm mt-1 truncate z-[1]" [appTooltip]="pl.name">{{ pl.name }}</p>
              </div>
            }
          </div>
        </div>
      }
    }
  `
})
export class PlaylistsComponent {
  constructor(public playlistService: PlaylistService) {}

  getPreviewGif(playlist: Playlist): GifFile {
    if (playlist.gifs.length > 0) {
      return playlist.gifs[0];
    }
    return { file: '', date: 0 };
  }
}
