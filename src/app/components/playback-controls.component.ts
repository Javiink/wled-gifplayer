import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsyncPipe } from '@angular/common';
import { Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { DevicePlaybackState, WledService } from '../services/wled.service';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-playback-controls',
  standalone: true,
  imports: [FormsModule, AsyncPipe, TooltipDirective],
  template: `
    @if (deviceState$ | async; as state) {
      <div
        class="flex flex-col justify-center gap-4 w-full max-w-2/5"
        [class.opacity-50]="!controlsEnabled(state)"
        [class.pointer-events-none]="!controlsEnabled(state)">
        <div class="flex items-center gap-3">
          <button
            type="button"
            appTooltip="Power"
            aria-label="Power"
            class="size-11 inline-flex items-center justify-center bg-cyan-900 hover:bg-cyan-800 shadow-lg shadow-cyan-800/50 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            [disabled]="!controlsEnabled(state)"
            (click)="onPowerChange(!state.on)">
            <i class="fas fa-power-off text-xl" [class.text-cyan-400]="state.on"></i>
          </button>
          <button
            type="button"
            [appTooltip]="state.frz ? 'Play' : 'Pause'"
            [attr.aria-label]="state.frz ? 'Play' : 'Pause'"
            class="size-11 inline-flex items-center justify-center bg-cyan-900 hover:bg-cyan-800 shadow-lg shadow-cyan-800/50 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            [disabled]="!controlsEnabled(state)"
            (click)="onFreezeChange(!state.frz)">
            <i class="fas text-xl" [class.fa-play]="state.frz" [class.fa-pause]="!state.frz"></i>
          </button>
        </div>

        <div class="flex items-center gap-3 bg-cyan-950 border border-cyan-700 rounded px-3 py-2 shadow-lg shadow-cyan-800/30">
          <i class="fas fa-circle-half-stroke shrink-0" aria-hidden="true"></i>
          <span class="shrink-0 min-w-8 px-2 py-0.5 rounded-full bg-cyan-800 text-xs tabular-nums text-center">{{ localBri }}</span>
          <input
            id="playback-brightness"
            type="range"
            min="0"
            max="255"
            appTooltip="Brightness"
            aria-label="Brightness"
            class="w-full accent-cyan-500 cursor-pointer disabled:cursor-not-allowed"
            [ngModel]="localBri"
            [disabled]="!controlsEnabled(state)"
            (ngModelChange)="onBrightnessInput($event)">
        </div>

        <div class="flex items-center gap-3 bg-cyan-950 border border-cyan-700 rounded px-3 py-2 shadow-lg shadow-cyan-800/30">
          <i class="fas fa-stopwatch shrink-0" aria-hidden="true"></i>
          <ng-template #speedHelpTpl>
            <p class="font-medium mb-1">Playback speed</p>
            <p class="opacity-80">0 = slowest, 255 = fastest. Default is 128.</p>
          </ng-template>
          <span class="shrink-0 min-w-8 px-2 py-0.5 rounded-full bg-cyan-800 text-xs tabular-nums text-center">{{ localSx }}</span>
          <input
            id="playback-speed"
            type="range"
            min="0"
            max="255"
            [appTooltip]="speedHelpTpl"
            aria-label="Speed"
            class="w-full accent-cyan-500 cursor-pointer disabled:cursor-not-allowed"
            [ngModel]="localSx"
            [disabled]="!controlsEnabled(state)"
            (ngModelChange)="onSpeedInput($event)">
          <button
            type="button"
            appTooltip="Reset speed"
            aria-label="Reset speed"
            class="shrink-0 cursor-pointer disabled:cursor-not-allowed opacity-70 hover:opacity-100"
            [disabled]="!controlsEnabled(state)"
            (click)="resetSpeed()">
            <i class="fas fa-rotate-left"></i>
          </button>
        </div>
      </div>
    }
  `
})
export class PlaybackControlsComponent implements OnInit, OnDestroy {
  readonly deviceState$;
  readonly defaultSpeed = 128;
  localBri = 128;
  localSx = 128;

  private bri$ = new Subject<number>();
  private sx$ = new Subject<number>();
  private subs = new Subscription();
  private syncingFromDevice = false;

  constructor(private wled: WledService) {
    this.deviceState$ = this.wled.deviceState$;
  }

  ngOnInit(): void {
    this.subs.add(
      this.wled.deviceState$.subscribe(state => {
        this.syncingFromDevice = true;
        this.localBri = state.bri;
        this.localSx = state.sx;
        // Allow the next tick so ngModel updates do not echo back as user input.
        queueMicrotask(() => { this.syncingFromDevice = false; });
      })
    );

    this.subs.add(
      this.bri$.pipe(debounceTime(200), distinctUntilChanged()).subscribe(bri => {
        this.wled.setBrightness(bri).subscribe();
      })
    );

    this.subs.add(
      this.sx$.pipe(debounceTime(200), distinctUntilChanged()).subscribe(sx => {
        this.wled.setSpeed(sx).subscribe();
      })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  controlsEnabled(state: DevicePlaybackState): boolean {
    return !!this.wled.getWledIp() && state.reachable;
  }

  onPowerChange(on: boolean): void {
    this.wled.setPower(on).subscribe();
  }

  onFreezeChange(frz: boolean): void {
    this.wled.setFreeze(frz).subscribe();
  }

  onBrightnessInput(bri: number): void {
    this.localBri = bri;
    if (!this.syncingFromDevice) {
      this.bri$.next(bri);
    }
  }

  onSpeedInput(sx: number): void {
    this.localSx = sx;
    if (!this.syncingFromDevice) {
      this.sx$.next(sx);
    }
  }

  resetSpeed(): void {
    this.localSx = this.defaultSpeed;
    this.wled.setSpeed(this.defaultSpeed).subscribe();
  }
}
