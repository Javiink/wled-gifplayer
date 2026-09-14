import { Component } from '@angular/core';
import { GifService } from '../services/gif.service';
import { WledService } from '../services/wled.service';
import { AsyncPipe } from '@angular/common';
import { TPipe } from '../i18n/t.pipe';
import { Observable } from 'rxjs';

@Component({
  selector: 'app-current-gif',
  standalone: true,
  imports: [AsyncPipe, TPipe],
  template: `
      <div class="text-center aspect-square">
        <div class="size-full mx-auto flex justify-center items-center">
          @if (currentGif | async) {
            <img [src]="gifService.getGifUrl((currentGif | async)!)" [attr.alt]="'currentGif.alt' | t" class="size-full shadow-lg shadow-cyan-500/50 ring-1 ring-cyan-400 rounded-sm gif">
          } @else {
            <div class="flex flex-col flex-nowrap size-full p-3 shadow-2xl shadow-cyan-500/50 ring-1 ring-cyan-400 rounded-sm">
              <p class="block text-8xl font-mono mt-auto">?</p>
              <small class="block mb-auto">{{ 'currentGif.empty' | t }}</small>
            </div>
          }
        </div>
      </div>
  `
})
export class CurrentGifComponent {
  currentGif: Observable<string | null>;

  constructor(public gifService: GifService, public wledService: WledService) {
    this.currentGif = wledService.currentGif$;
    this.wledService.refreshDeviceState();
  }
}
