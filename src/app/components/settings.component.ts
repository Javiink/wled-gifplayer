import { AsyncPipe } from '@angular/common';
import { Component, ElementRef, OnDestroy, ViewChild } from '@angular/core';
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
import { DevicePlaybackState } from '../models/wled.model';
import { GifStoragePanelComponent } from './gif-storage-panel.component';
import { AppBackupService } from '../services/app-backup.service';

type SettingsMode = 'manual' | 'dropdown';
export type SettingsSection = 'general' | 'storage' | 'backup';
type BackupFeedback = 'success' | 'not_json' | 'invalid_shape' | 'unsupported_version' | null;

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [FormsModule, TPipe, AsyncPipe, GifStoragePanelComponent],
  host: { class: 'flex flex-col w-full min-h-0 max-sm:h-full' },
  template: `
    <div
      class="flex flex-col w-full max-w-[min(42rem,calc(100vw-3.5rem))] min-h-0
             max-sm:flex-1 max-sm:h-full
             sm:h-[min(36rem,calc(100dvh-5.5rem))] sm:max-h-[calc(100dvh-5.5rem)]">
      <p class="mb-3 sm:mb-4 text-xl shrink-0 pe-6">
        <i class="fas fa-cog me-2"></i> {{ 'settings.title' | t }}
      </p>

      <div class="flex flex-col md:flex-row gap-3 md:gap-4 min-h-0 flex-1 overflow-hidden">
        <div
          role="tablist"
          [attr.aria-label]="'settings.title' | t"
          class="flex md:flex-col gap-1 shrink-0 overflow-x-auto md:overflow-visible
                 border-b md:border-b-0 md:border-e border-cyan-800 pb-2 md:pb-0 md:pe-3">
          @for (section of sections; track section.id; let i = $index) {
            <button
              type="button"
              role="tab"
              [id]="'settings-tab-' + section.id"
              [attr.aria-selected]="activeSection === section.id"
              [attr.aria-controls]="'settings-panel-' + section.id"
              [attr.tabindex]="activeSection === section.id ? 0 : -1"
              (click)="selectSection(section.id)"
              (keydown)="onTabKeydown($event, i)"
              class="shrink-0 whitespace-nowrap px-3 py-2 rounded text-start text-sm cursor-pointer
                     focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400
                     {{ activeSection === section.id
                       ? 'bg-cyan-700 text-white shadow-md shadow-cyan-700/40'
                       : 'text-cyan-200/80 hover:bg-cyan-900 hover:text-cyan-50' }}">
              <i class="fas {{ section.icon }} me-2" aria-hidden="true"></i>{{ section.labelKey | t }}
            </button>
          }
        </div>

        <div class="min-w-0 min-h-0 flex-1 flex flex-col overflow-hidden">
          @if (activeSection === 'general') {
            <div
              role="tabpanel"
              id="settings-panel-general"
              aria-labelledby="settings-tab-general"
              class="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1 [scrollbar-gutter:stable]">
                <div class="space-y-2 mb-4 text-sm text-cyan-300/90">
                  <p>{{ 'settings.help.generalIp' | t }}</p>
                  <p>{{ 'settings.help.generalScan' | t }}</p>
                </div>

                <p class="mb-2"><i class="fas fa-wifi me-2"></i> {{ 'settings.deviceIp' | t }}</p>

                @if (mode === 'manual') {
                  <div class="flex flex-wrap flex-col sm:flex-row gap-2">
                    <input
                      [(ngModel)]="wledIp"
                      [placeholder]="'settings.ipPlaceholder' | t"
                      class="min-w-0 w-full sm:flex-1 bg-cyan-900 border border-cyan-700 p-2 rounded-lg"
                    >
                    <button
                      type="button"
                      (click)="scan()"
                      [disabled]="scanning"
                      class="shrink-0 bg-cyan-700 shadow-lg shadow-cyan-700/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      @if (scanning) {
                        <i class="fas fa-spinner fa-spin"></i>
                      } @else {
                        <i class="fas fa-search"></i>
                      }
                      {{ 'settings.scan' | t }}
                    </button>
                  </div>
                } @else {
                  <div class="flex flex-wrap flex-col sm:flex-row gap-2 max-w-full">
                    <select
                      [(ngModel)]="selectedIp"
                      (change)="onDeviceSelected($any($event.target).value)"
                      class="min-w-0 max-w-full w-full sm:flex-1 bg-cyan-900 border border-cyan-700 p-2 rounded-lg"
                    >
                      @if (devices.length === 0) {
                        <option value="" disabled>{{ 'settings.selectDevice' | t }}</option>
                      }
                      @for (device of devices; track device.ip) {
                        <option [value]="device.ip">{{ formatDevice(device) }}</option>
                      }
                      <option [value]="manualOptionValue">{{ 'settings.enterIpManually' | t }}</option>
                    </select>
                    <button
                      type="button"
                      (click)="scan()"
                      [disabled]="scanning"
                      class="shrink-0 bg-cyan-700 shadow-lg shadow-cyan-700/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      @if (scanning) {
                        <i class="fas fa-spinner fa-spin"></i>
                      } @else {
                        <i class="fas fa-search"></i>
                      }
                      {{ 'settings.scan' | t }}
                    </button>
                  </div>
                }

                @if (scanning) {
                  <p class="mt-2 text-sm text-cyan-300/80">
                    <i class="fas fa-spinner fa-spin"></i> {{ 'settings.scanning' | t }}<br>{{ 'settings.scanningHint' | t }}
                  </p>
                } @else if (scanCompleted && mode === 'dropdown' && devices.length === 0) {
                  <p class="mt-2 text-sm text-cyan-300/80">{{ 'settings.noDevices' | t }}</p>
                }

                <div class="mt-6 pb-1">
                  <label class="block mb-2" for="settings-language">
                    <i class="fas fa-language me-2"></i> {{ 'settings.language.label' | t }}
                  </label>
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
              </div>

              <div class="shrink-0 mt-auto pt-3 flex justify-end border-t border-cyan-800/60 bg-cyan-950">
                <button
                  type="button"
                  (click)="save()"
                  [disabled]="mode === 'dropdown' && (!selectedIp || selectedIp === manualOptionValue)"
                  class="bg-cyan-500 shadow-lg shadow-cyan-500/50 px-4 py-2 rounded cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <i class="fas fa-save"></i> {{ 'common.save' | t }}
                </button>
              </div>
            </div>
          }

          @if (activeSection === 'storage') {
            <div
              role="tabpanel"
              id="settings-panel-storage"
              aria-labelledby="settings-tab-storage"
              class="flex flex-col min-h-0 flex-1 overflow-hidden">
              @if (deviceState$ | async; as state) {
                @if (storageManagerEnabled(state)) {
                  <app-gif-storage-panel class="flex flex-col min-h-0 flex-1 overflow-hidden h-full" />
                } @else {
                  <p class="text-sm text-cyan-300/80">{{ 'settings.manageStorageDisabled' | t }}</p>
                }
              }
            </div>
          }

          @if (activeSection === 'backup') {
            <div
              role="tabpanel"
              id="settings-panel-backup"
              aria-labelledby="settings-tab-backup"
              class="flex flex-col min-h-0 flex-1 overflow-hidden">
              <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1 [scrollbar-gutter:stable] space-y-4">
                <div class="space-y-2 text-sm text-cyan-300/90">
                  <p>{{ 'settings.backup.help' | t }}</p>
                  <p class="text-amber-200/90">{{ 'settings.backup.replaceWarning' | t }}</p>
                </div>

                <div>
                  <p class="mb-2 font-medium">{{ 'settings.backup.exportTitle' | t }}</p>
                  <p class="mb-3 text-sm text-cyan-300/80">{{ 'settings.backup.exportHelp' | t }}</p>
                  <button
                    type="button"
                    (click)="exportBackup()"
                    class="bg-cyan-700 shadow-lg shadow-cyan-700/50 px-4 py-2 rounded cursor-pointer">
                    <i class="fas fa-download me-2" aria-hidden="true"></i>{{ 'settings.backup.export' | t }}
                  </button>
                </div>

                <div class="border-t border-cyan-800/60 pt-4">
                  <p class="mb-2 font-medium">{{ 'settings.backup.importTitle' | t }}</p>
                  <p class="mb-3 text-sm text-cyan-300/80">{{ 'settings.backup.importHelp' | t }}</p>

                  @if (!confirmImport) {
                    <button
                      type="button"
                      (click)="confirmImport = true; backupFeedback = null"
                      class="border border-amber-500/60 text-amber-200 hover:bg-amber-950/40 px-4 py-2 rounded cursor-pointer">
                      <i class="fas fa-upload me-2" aria-hidden="true"></i>{{ 'settings.backup.import' | t }}
                    </button>
                  } @else {
                    <p class="text-sm text-amber-200/90 mb-3">{{ 'settings.backup.importConfirm' | t }}</p>
                    <div class="flex flex-wrap gap-2">
                      <button
                        type="button"
                        (click)="cancelImportConfirm()"
                        [disabled]="importing"
                        class="bg-cyan-800 px-3 py-2 rounded cursor-pointer disabled:opacity-50">
                        {{ 'common.cancel' | t }}
                      </button>
                      <button
                        type="button"
                        (click)="pickImportFile()"
                        [disabled]="importing"
                        class="border border-amber-500/60 text-amber-200 hover:bg-amber-950/40 px-3 py-2 rounded cursor-pointer disabled:opacity-50">
                        @if (importing) {
                          <i class="fas fa-spinner fa-spin me-1" aria-hidden="true"></i>
                        } @else {
                          <i class="fas fa-file-import me-1" aria-hidden="true"></i>
                        }
                        {{ 'settings.backup.chooseFile' | t }}
                      </button>
                    </div>
                  }

                  <input
                    #backupFileInput
                    type="file"
                    accept="application/json,.json"
                    class="hidden"
                    (change)="onBackupFileSelected($event)"
                  />

                  @if (backupFeedback === 'success') {
                    <p class="mt-3 text-sm text-emerald-300/90">
                      <i class="fas fa-check me-1" aria-hidden="true"></i>{{ 'settings.backup.importSuccess' | t }}
                    </p>
                  } @else if (backupFeedback) {
                    <p class="mt-3 text-sm text-red-300/90">
                      <i class="fas fa-triangle-exclamation me-1" aria-hidden="true"></i>{{ backupErrorKey | t }}
                    </p>
                  }
                </div>
              </div>
            </div>
          }
        </div>
      </div>
    </div>
  `
})
export class SettingsComponent implements OnDestroy {
  @ViewChild('backupFileInput') backupFileInput?: ElementRef<HTMLInputElement>;

  wledIp = '';
  selectedIp = '';
  devices: WledMatrixDevice[] = [];
  mode: SettingsMode = 'manual';
  scanning = false;
  scanCompleted = false;
  close!: (result?: unknown) => void;
  languagePreference: LanguagePreference = 'auto';
  activeSection: SettingsSection = 'general';
  confirmImport = false;
  importing = false;
  backupFeedback: BackupFeedback = null;
  readonly availableLangs;
  readonly langLabel = langSelectLabel;
  readonly deviceState$: Observable<DevicePlaybackState>;
  readonly sections: ReadonlyArray<{ id: SettingsSection; labelKey: string; icon: string }> = [
    { id: 'general', labelKey: 'settings.nav.general', icon: 'fa-sliders' },
    { id: 'storage', labelKey: 'settings.nav.storage', icon: 'fa-hard-drive' },
    { id: 'backup', labelKey: 'settings.nav.backup', icon: 'fa-file-arrow-down' }
  ];

  readonly manualOptionValue = MANUAL_OPTION_VALUE;

  private abortScan$ = new Subject<void>();
  private scanSub?: Subscription;

  constructor(
    protected wledService: WledService,
    private discovery: WledDiscoveryService,
    private languagePrefs: LanguagePreferenceService,
    private backup: AppBackupService,
    private t: TranslocoService
  ) {
    this.wledIp = wledService.getWledIp() || '';
    this.availableLangs = languagePrefs.availableLangs;
    this.languagePreference = languagePrefs.getPreference();
    this.deviceState$ = wledService.deviceState$;
  }

  get backupErrorKey(): string {
    switch (this.backupFeedback) {
      case 'not_json':
        return 'settings.backup.errorNotJson';
      case 'unsupported_version':
        return 'settings.backup.errorUnsupportedVersion';
      case 'invalid_shape':
        return 'settings.backup.errorInvalid';
      default:
        return 'settings.backup.errorInvalid';
    }
  }

  ngOnDestroy(): void {
    this.stopScan();
  }

  selectSection(section: SettingsSection): void {
    this.activeSection = section;
  }

  onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = this.sections.length - 1;
    let next = index;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = index === last ? 0 : index + 1;
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      next = index === 0 ? last : index - 1;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = last;
    } else {
      return;
    }
    event.preventDefault();
    this.selectSection(this.sections[next].id);
    queueMicrotask(() => {
      document.getElementById(`settings-tab-${this.sections[next].id}`)?.focus();
    });
  }

  onLanguageChange(preference: LanguagePreference): void {
    this.languagePrefs.setPreference(preference);
  }

  storageManagerEnabled(state: DevicePlaybackState): boolean {
    return !!this.wledService.getWledIp() && state.reachable;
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

  exportBackup(): void {
    this.backup.exportToFile();
  }

  cancelImportConfirm(): void {
    this.confirmImport = false;
    this.importing = false;
  }

  pickImportFile(): void {
    this.backupFeedback = null;
    const input = this.backupFileInput?.nativeElement;
    if (!input) {
      return;
    }
    input.value = '';
    input.click();
  }

  async onBackupFileSelected(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) {
      return;
    }

    this.importing = true;
    this.backupFeedback = null;
    try {
      const result = await this.backup.importFromFile(file);
      if (result.ok) {
        this.backupFeedback = 'success';
        this.confirmImport = false;
        this.syncFormFromServices();
      } else {
        this.backupFeedback = result.error;
      }
    } catch {
      this.backupFeedback = 'invalid_shape';
    } finally {
      this.importing = false;
      input.value = '';
    }
  }

  private syncFormFromServices(): void {
    this.wledIp = this.wledService.getWledIp() || '';
    this.selectedIp = '';
    this.mode = 'manual';
    this.languagePreference = this.languagePrefs.getPreference();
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
