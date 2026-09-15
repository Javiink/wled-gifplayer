import { AsyncPipe } from '@angular/common';
import { Component, OnDestroy } from '@angular/core';
import { WledService } from '../services/wled.service';
import {
  MANUAL_OPTION_VALUE,
  WledDiscoveryService,
  WledMatrixDevice
} from '../services/wled-discovery.service';
import { FormsModule } from '@angular/forms';
import { Observable, Subject, Subscription } from 'rxjs';
import { TranslocoService } from '@jsverse/transloco';
import { TPipe } from '../i18n/t.pipe';
import { LanguagePreferenceService } from '../i18n/language-preference.service';
import { LanguagePreference, langSelectLabel } from '../i18n/available-langs';
import { ModalService } from '../services/modal.service';
import { DevicePlaybackState } from '../models/wled.model';
import { GifStorageModalComponent } from './gif-storage-modal.component';
import { TooltipDirective } from './tooltip/tooltip.directive';

type SettingsMode = 'manual' | 'dropdown';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule, TPipe, AsyncPipe, TooltipDirective],
  template: `
    <p class="mb-4 text-xl"><i class="fas fa-cog me-2"></i> {{ 'settings.title' | t }}</p>
    <div class="max-w-full">
      <p class="mb-2"><i class="fas fa-wifi me-2"></i> {{ 'settings.deviceIp' | t }}</p>

      @if (mode === 'manual') {
        <div class="flex flex-wrap flex-col md:flex-row gap-2">
          <input
            [(ngModel)]="wledIp"
            [placeholder]="'settings.ipPlaceholder' | t"
            class="min-w-0 flex-1 bg-cyan-900 border border-cyan-700 p-2 rounded-lg"
          >
          <div class="flex flex-wrap sm:flex-nowrap gap-2">
            <button
              (click)="scan()"
              [disabled]="scanning"
              class="shrink-0 grow bg-cyan-700 shadow-lg shadow-cyan-700/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              @if (scanning) {
                <i class="fas fa-spinner fa-spin"></i>
              } @else {
                <i class="fas fa-search"></i>
              }
              {{ 'settings.scan' | t }}
            </button>
            <button
              (click)="save()"
              class="shrink-0 grow bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer"
            >
              <i class="fas fa-save"></i> {{ 'common.save' | t }}
            </button>
          </div>
        </div>
      } @else {
        <div class="flex flex-wrap flex-col md:flex-row gap-2 max-w-full">
          <select
            [(ngModel)]="selectedIp"
            (change)="onDeviceSelected($any($event.target).value)"
            class="min-w-0 max-w-full flex-1 bg-cyan-900 border border-cyan-700 p-2 rounded-lg"
          >
            @if (devices.length === 0) {
              <option value="" disabled>{{ 'settings.selectDevice' | t }}</option>
            }
            @for (device of devices; track device.ip) {
              <option [value]="device.ip">{{ formatDevice(device) }}</option>
            }
            <option [value]="manualOptionValue">{{ 'settings.enterIpManually' | t }}</option>
          </select>
          <div class="flex flex-wrap sm:flex-nowrap gap-2">
            <button
              (click)="scan()"
              [disabled]="scanning"
              class="shrink-0 grow bg-cyan-700 shadow-lg shadow-cyan-700/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              @if (scanning) {
                <i class="fas fa-spinner fa-spin"></i>
              } @else {
                <i class="fas fa-search"></i>
              }
              {{ 'settings.scan' | t }}
            </button>
            <button
              (click)="save()"
              [disabled]="!selectedIp || selectedIp === manualOptionValue"
              class="shrink-0 grow bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <i class="fas fa-save"></i> {{ 'common.save' | t }}
            </button>
          </div>
        </div>
      }

      @if (scanning) {
        <p class="mt-2 text-sm text-cyan-300/80">
          <i class="fas fa-spinner fa-spin"></i> {{ 'settings.scanning' | t }}<br>{{ 'settings.scanningHint' | t }}
        </p>
      } @else if (scanCompleted && mode === 'dropdown' && devices.length === 0) {
        <p class="mt-2 text-sm text-cyan-300/80">{{ 'settings.noDevices' | t }}</p>
      }

      <div class="mt-6">
        <label class="block mb-2" for="settings-language"><i class="fas fa-language me-2"></i> {{ 'settings.language.label' | t }}</label>
        <select
          id="settings-language"
          [(ngModel)]="languagePreference"
          (ngModelChange)="onLanguageChange($event)"
          class="w-full max-w-full bg-cyan-900 border border-cyan-700 p-2 rounded-lg"
        >
          <option value="auto">{{ 'settings.language.auto' | t }}</option>
          @for (lang of availableLangs; track lang.id) {
            <option [value]="lang.id">{{ langLabel(lang) }}</option>
          }
        </select>
      </div>

      <div class="mt-6">
        <p class="mb-2"><i class="fas fa-hard-drive me-2"></i> {{ 'settings.storageSection' | t }}</p>
        @if (deviceState$ | async; as state) {
          <button
            type="button"
            (click)="openStorageManager()"
            [disabled]="!storageManagerEnabled(state)"
            [appTooltip]="storageManagerEnabled(state) ? '' : ('settings.manageStorageDisabled' | t)"
            class="w-full bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed">
            <i class="fas fa-folder-open me-1"></i>{{ 'settings.manageStorage' | t }}
          </button>
        }
      </div>
    </div>
  `
})
export class SettingsComponent implements OnDestroy {
  wledIp = '';
  selectedIp = '';
  devices: WledMatrixDevice[] = [];
  mode: SettingsMode = 'manual';
  scanning = false;
  scanCompleted = false;
  close!: (result?: unknown) => void;
  languagePreference: LanguagePreference = 'auto';
  readonly availableLangs;
  readonly langLabel = langSelectLabel;
  readonly deviceState$: Observable<DevicePlaybackState>;

  readonly manualOptionValue = MANUAL_OPTION_VALUE;

  private abortScan$ = new Subject<void>();
  private scanSub?: Subscription;

  constructor(
    protected wledService: WledService,
    private discovery: WledDiscoveryService,
    private languagePrefs: LanguagePreferenceService,
    private t: TranslocoService,
    private modal: ModalService
  ) {
    this.wledIp = wledService.getWledIp() || '';
    this.availableLangs = languagePrefs.availableLangs;
    this.languagePreference = languagePrefs.getPreference();
    this.deviceState$ = wledService.deviceState$;
  }

  ngOnDestroy(): void {
    this.stopScan();
  }

  onLanguageChange(preference: LanguagePreference): void {
    this.languagePrefs.setPreference(preference);
  }

  storageManagerEnabled(state: DevicePlaybackState): boolean {
    return !!this.wledService.getWledIp() && state.reachable;
  }

  async openStorageManager(): Promise<void> {
    await this.modal.open(GifStorageModalComponent);
  }

  scan(): void {
    this.stopScan();
    this.scanning = true;
    this.scanCompleted = false;
    this.mode = 'dropdown';
    this.devices = [];
    this.selectedIp = '';
    this.abortScan$ = new Subject<void>();

    const seedIp = (this.wledIp.trim() || this.wledService.getWledIp()) ?? null;

    this.scanSub = this.discovery.discover(seedIp, this.abortScan$).subscribe({
      next: event => {
        if (event.kind === 'device') {
          this.devices = [...this.devices, event.device];
          if (!this.selectedIp) {
            this.selectedIp = event.device.ip;
            this.wledIp = event.device.ip;
          }
        }
      },
      error: () => {
        this.scanning = false;
        this.scanCompleted = true;
      },
      complete: () => {
        this.scanning = false;
        this.scanCompleted = true;
        if (this.devices.length > 0 && !this.selectedIp) {
          this.selectedIp = this.devices[0].ip;
          this.wledIp = this.devices[0].ip;
        }
      }
    });
  }

  onDeviceSelected(value: string): void {
    if (value === this.manualOptionValue) {
      this.stopScan();
      this.mode = 'manual';
      this.scanCompleted = false;
      return;
    }

    this.wledIp = value;
  }

  formatDevice(device: WledMatrixDevice): string {
    return this.t.translate('settings.deviceFormat', {
      name: device.name,
      ip: device.ip,
      width: device.width,
      height: device.height
    });
  }

  save(): void {
    const ip = this.mode === 'dropdown' ? this.selectedIp : this.wledIp;
    if (!ip || ip === this.manualOptionValue) return;

    this.wledService.setWledIp(ip.trim());
    this.wledService.refreshDeviceState();
    this.stopScan();
    if (this.close) this.close();
  }

  private stopScan(): void {
    this.scanSub?.unsubscribe();
    this.scanSub = undefined;
    if (!this.abortScan$.closed) {
      this.abortScan$.next();
      this.abortScan$.complete();
    }
    this.scanning = false;
  }
}
