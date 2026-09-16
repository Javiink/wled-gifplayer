import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AsyncPipe, NgClass } from '@angular/common';
import { TPipe } from '../i18n/t.pipe';
import { Observable, Subject, Subscription } from 'rxjs';
import { debounceTime, distinctUntilChanged } from 'rxjs/operators';
import { ModalService } from '../services/modal.service';
import { fsUsageParts } from '../services/wled-storage.service';
import { WledService } from '../services/wled.service';
import { DevicePlaybackState, DeviceStatusView, FilesystemInfo } from '../models/wled.model';
import { SettingsComponent } from './settings.component';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-playback-controls',
  standalone: true,
  imports: [FormsModule, AsyncPipe, NgClass, TooltipDirective, TPipe],
  host: { class: 'block h-full w-full min-h-0' },
  template: `
    @if (deviceState$ | async; as state) {
      <div class="flex flex-col w-full h-full min-h-0">
        <div
          class="flex flex-col justify-center gap-3 flex-1 min-h-0"
          [class.opacity-50]="!controlsEnabled(state)"
          [class.pointer-events-none]="!controlsEnabled(state)">

        <div class="flex items-center gap-3 px-0.5">
          <i class="w-5 fas fa-circle-half-stroke shrink-0 text-cyan-300/90" aria-hidden="true"></i>
          <span
            class="w-10 shrink-0 min-w-10 px-2 py-0.5 rounded-full bg-cyan-900
                   text-xs tabular-nums text-center text-cyan-200">
            {{ brightnessPercent }}%
          </span>
          <input
            id="playback-brightness"
            type="range"
            min="1"
            max="255"
            [appTooltip]="'playback.brightness' | t"
            [attr.aria-label]="'playback.brightnessAria' | t: { percent: brightnessPercent }"
            [attr.aria-valuetext]="brightnessPercent + '%'"
            class="w-full accent-cyan-500 cursor-pointer disabled:cursor-not-allowed"
            [ngModel]="localBri"
            [disabled]="!controlsEnabled(state)"
            (ngModelChange)="onBrightnessInput($event)">
        </div>

        <div class="flex items-center gap-3 px-0.5">
          <i class="w-5 fas fa-stopwatch shrink-0 text-cyan-300/90" aria-hidden="true"></i>
          <ng-template #speedHelpTpl>
            <p class="font-medium mb-1">{{ 'playback.speedHelpTitle' | t }}</p>
            <p class="opacity-80">{{ 'playback.speedHelpBody' | t }}</p>
          </ng-template>
          <span
            class="w-10 shrink-0 min-w-8 px-2 py-0.5 rounded-full bg-cyan-900
                   text-xs tabular-nums text-center text-cyan-200">
            {{ localSx }}
          </span>
          <input
            id="playback-speed"
            type="range"
            min="0"
            max="255"
            [appTooltip]="speedHelpTpl"
            [attr.aria-label]="'playback.speed' | t"
            class="w-full accent-cyan-500 cursor-pointer disabled:cursor-not-allowed"
            [ngModel]="localSx"
            [disabled]="!controlsEnabled(state)"
            (ngModelChange)="onSpeedInput($event)">
          <button
            type="button"
            [appTooltip]="'playback.resetSpeed' | t"
            [attr.aria-label]="'playback.resetSpeed' | t"
            class="shrink-0 size-8 inline-flex items-center justify-center rounded
                   text-cyan-300/80 hover:text-cyan-100 hover:bg-cyan-900/80
                   cursor-pointer disabled:cursor-not-allowed
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            [disabled]="!controlsEnabled(state)"
            (click)="resetSpeed()">
            <i class="fas fa-rotate-left" aria-hidden="true"></i>
          </button>
        </div>
        <div class="flex mt-6 items-center gap-3">
          <button
            type="button"
            [appTooltip]="'playback.power' | t"
            [attr.aria-label]="'playback.power' | t"
            class="size-12 inline-flex items-center justify-center rounded
                   cursor-pointer transition-colors
                   disabled:opacity-50 disabled:cursor-not-allowed
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            [ngClass]="state.on
              ? 'bg-cyan-500 hover:bg-cyan-400 text-slate-950'
              : 'bg-cyan-900/80 hover:bg-cyan-800 ring-1 ring-cyan-700/80 text-cyan-200'"
            [attr.aria-pressed]="state.on"
            [disabled]="!controlsEnabled(state)"
            (click)="onPowerChange(!state.on)">
            <i class="fas fa-power-off text-xl" aria-hidden="true"></i>
          </button>
          <button
            type="button"
            [appTooltip]="(state.frz ? 'playback.play' : 'playback.pause') | t"
            [attr.aria-label]="(state.frz ? 'playback.play' : 'playback.pause') | t"
            class="size-12 inline-flex items-center justify-center rounded
                   cursor-pointer transition-colors
                   disabled:opacity-50 disabled:cursor-not-allowed
                   focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
            [ngClass]="!state.frz
              ? 'bg-cyan-800 hover:bg-cyan-700 ring-1 ring-cyan-600/70 text-cyan-100'
              : 'bg-cyan-900/80 hover:bg-cyan-800 ring-1 ring-cyan-700/80 text-cyan-200'"
            [attr.aria-pressed]="!state.frz"
            [disabled]="!controlsEnabled(state)"
            (click)="onFreezeChange(!state.frz)">
            <i
              class="fas text-xl"
              [class.fa-play]="state.frz"
              [class.fa-pause]="!state.frz"
              aria-hidden="true"></i>
          </button>
        </div>
        </div>

        @if (deviceStatus$ | async; as status) {
          <div
            class="mt-auto pt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-cyan-300/80"
            role="status">
            <span
              class="size-2 rounded-full shrink-0"
              [class.bg-emerald-400]="status.reachable"
              [class.bg-red-400]="!status.reachable"
              aria-hidden="true"></span>
            @if (status.reachable) {
              <span>{{ 'deviceStatus.connected' | t }}</span>
              @if (status.name) {
                <span class="opacity-50" aria-hidden="true">·</span>
                <span class="truncate max-w-40">{{ status.name }}</span>
              }
              @if (status.version) {
                <span class="opacity-50" aria-hidden="true">·</span>
                <span>{{ 'deviceStatus.version' | t: { version: status.version } }}</span>
              }
              @if (status.fs; as fs) {
                @let usage = fsUsage(fs);
                <span class="opacity-50" aria-hidden="true">·</span>
                <button
                  type="button"
                  [appTooltip]="'storageManager.usageTooltip' | t: { used: usage.usedKb, total: usage.totalKb }"
                  tooltipPlacement="top"
                  [attr.aria-label]="'deviceStatus.storageAria' | t: { percent: usage.percent }"
                  class="inline-flex items-center gap-1 tabular-nums text-cyan-200 hover:text-cyan-50 cursor-pointer
                         underline-offset-2 hover:underline rounded-sm
                         focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                  (click)="openStorage()">
                  <i class="fas fa-hard-drive" aria-hidden="true"></i>
                  {{ 'storageManager.usagePercent' | t: { percent: usage.percent } }}
                </button>
              }
            } @else if (status.hasIp) {
              <span>{{ 'deviceStatus.disconnected' | t }}</span>
            } @else {
              <button
                type="button"
                [appTooltip]="'deviceStatus.openSettings' | t"
                tooltipPlacement="top"
                [attr.aria-label]="'deviceStatus.openSettings' | t"
                class="text-cyan-200 hover:text-cyan-50 cursor-pointer
                       underline-offset-2 hover:underline rounded-sm
                       focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                (click)="openSettings()">
                {{ 'deviceStatus.noDevice' | t }}
              </button>
            }
          </div>
        }
      </div>
    }
  `
})
export class PlaybackControlsComponent implements OnInit, OnDestroy {
  readonly deviceState$;
  readonly deviceStatus$: Observable<DeviceStatusView>;
  readonly defaultSpeed = 128;
  localBri = 128;
  localSx = 128;

  private bri$ = new Subject<number>();
  private sx$ = new Subject<number>();
  private subs = new Subscription();
  private syncingFromDevice = false;

  constructor(
    private wled: WledService,
    private modal: ModalService
  ) {
    this.deviceState$ = this.wled.deviceState$;
    this.deviceStatus$ = this.wled.deviceStatus$;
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

  get brightnessPercent(): number {
    // bri is 1–255; (1/255)*100 rounds to 0, so floor the display at 1%.
    return Math.max(1, Math.round((this.localBri / 255) * 100));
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

  fsUsage(fs: FilesystemInfo) {
    return fsUsageParts(fs);
  }

  async openStorage(): Promise<void> {
    await this.modal.open(SettingsComponent, { activeSection: 'storage' }, { fullHeightMobile: true });
  }

  async openSettings(): Promise<void> {
    await this.modal.open(SettingsComponent, undefined, { fullHeightMobile: true });
  }
}
