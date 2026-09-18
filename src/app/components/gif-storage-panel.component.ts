import { Component, OnDestroy, OnInit } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Observable, Subscription, concat, of } from 'rxjs';
import { catchError, finalize, map, switchMap, tap, toArray } from 'rxjs/operators';
import { TPipe } from '../i18n/t.pipe';
import { GifFile } from '../models/gif.model';
import { DeviceFile, FilesystemInfo } from '../models/wled.model';
import { BusyService } from '../services/busy.service';
import { GifProtectionService } from '../services/gif-protection.service';
import { GifService } from '../services/gif.service';
import { WledNotificationsService } from '../services/wled-notifications.service';
import { fsAllocatedBytes, fsUsageFromBytes, WledStorageService } from '../services/wled-storage.service';
import { WledService } from '../services/wled.service';
import { GifItemComponent } from './gif-item.component';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-gif-storage-panel',
  standalone: true,
  imports: [GifItemComponent, TPipe, TooltipDirective],
  host: { class: 'flex flex-col min-h-0 flex-1 overflow-hidden' },
  template: `
    <div class="flex flex-col min-h-0 flex-1 overflow-hidden">
      @if (loading) {
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
          <p class="mb-3 text-sm text-cyan-300/90">{{ 'storageManager.evictionHelp' | t }}</p>
          <div class="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-cyan-300/80">
            <span><i class="fas fa-lock-open me-1"></i>{{ 'storageManager.lockLegendOpen' | t }}</span>
            <span><i class="fas fa-lock me-1 text-amber-300"></i>{{ 'storageManager.lockLegendClosed' | t }}</span>
          </div>
          <p class="text-sm text-cyan-300/80">
            <i class="fas fa-spinner fa-spin me-1"></i>{{ 'storageManager.loading' | t }}
          </p>
        </div>
      } @else if (loadError) {
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1">
          <p class="mb-3 text-sm text-cyan-300/90">{{ 'storageManager.evictionHelp' | t }}</p>
          <p class="text-sm text-red-400">{{ 'storageManager.loadError' | t }}</p>
        </div>
      } @else {
        <div
          class="shrink-0 mb-3 pb-3 border-b border-cyan-800/60"
          [appTooltip]="usageTooltip"
          tooltipPlacement="top">
          <div class="flex items-center justify-between text-xs text-cyan-300 mb-1">
            <span>{{ 'storageManager.usageLabel' | t }}</span>
            <span class="tabular-nums">{{ usagePercentLabel }}</span>
          </div>
          <div class="h-2.5 w-full rounded-full bg-cyan-900 overflow-hidden ring-1 ring-cyan-700">
            <div
              class="h-full transition-[width,background-color] duration-200"
              [class.bg-emerald-500]="usagePercent < 70"
              [class.bg-amber-400]="usagePercent >= 70 && usagePercent < 90"
              [class.bg-red-500]="usagePercent >= 90"
              [style.width.%]="usagePercent">
            </div>
          </div>
        </div>

        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain pe-1 [scrollbar-gutter:stable]">
          <p class="mb-3 text-sm text-cyan-300/90">{{ 'storageManager.evictionHelp' | t }}</p>
          <div class="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-xs text-cyan-300/80">
            <span><i class="fas fa-lock-open me-1"></i>{{ 'storageManager.lockLegendOpen' | t }}</span>
            <span><i class="fas fa-lock me-1 text-amber-300"></i>{{ 'storageManager.lockLegendClosed' | t }}</span>
          </div>

          <p class="mb-3 text-base font-medium">
            <i class="fas fa-images me-2" aria-hidden="true"></i>{{ 'storageManager.deviceGifs' | t }}
          </p>

          @if (gifs.length === 0) {
            <p class="text-sm text-cyan-400/70">{{ 'storageManager.empty' | t }}</p>
          } @else {
            <div class="grid gap-4 gif-grid pb-2">
              @for (file of gifs; track file.name) {
                <div class="flex flex-col gap-1 min-w-0">
                  @if (catalogGif(file); as gif) {
                    <app-gif-item
                      [gif]="gif"
                      [showFavorite]="false"
                      [showPlaylistPicker]="false"
                      [showLock]="true"
                      [showRemove]="canDelete(file.name)"
                      removeTooltipKey="storageManager.delete"
                      (remove)="deleteOne(file)">
                    </app-gif-item>
                  } @else {
                    <div
                      tabindex="0"
                      class="relative group aspect-square rounded-xs drop-shadow-xl drop-shadow-cyan-900 hover:ring-1 hover:ring-cyan-300 bg-cyan-950 border border-cyan-800 outline-none focus-visible:ring-1 focus-visible:ring-cyan-300"
                      [class.revealed]="mobileRevealed === file.name"
                      (click)="revealMobile(file.name, $event)">
                      <div class="absolute inset-0 p-2 flex items-center justify-center overflow-hidden">
                        <span class="text-[10px] sm:text-xs text-cyan-200 text-center break-all leading-tight">{{ file.name }}</span>
                      </div>

                      @if (isProtected(file.name)) {
                        <button
                          type="button"
                          (click)="toggleLock(file.name, $event)"
                          [appTooltip]="'storageManager.unlock' | t"
                          class="absolute left-1 top-1 z-10 opacity-90 hover:opacity-100 sm:text-base text-xl text-amber-300 text-shadow-sm text-shadow-black cursor-pointer">
                          <i class="fas fa-lock"></i>
                        </button>
                      }

                      <div
                        class="absolute inset-0 p-1 transition-opacity pointer-events-none opacity-0 max-sm:group-[.revealed]:opacity-90 sm:group-hover:opacity-90 max-sm:group-[.revealed]:pointer-events-auto sm:group-hover:pointer-events-auto">
                        @if (!isProtected(file.name)) {
                          <button
                            type="button"
                            (click)="toggleLock(file.name, $event)"
                            [appTooltip]="'storageManager.lock' | t"
                            class="absolute left-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-white text-shadow-sm text-shadow-black cursor-pointer">
                            <i class="fas fa-lock-open"></i>
                          </button>
                        }
                        @if (canDelete(file.name)) {
                          <button
                            type="button"
                            (click)="deleteOne(file); $event.stopPropagation()"
                            [appTooltip]="'storageManager.delete' | t"
                            class="absolute right-1 top-0 opacity-50 hover:opacity-100 group-[.revealed]:opacity-100 sm:text-base text-xl text-red-400 text-shadow-sm text-shadow-black cursor-pointer">
                            <i class="fas fa-trash"></i>
                          </button>
                        }
                      </div>
                    </div>
                  }
                  <p class="text-[10px] sm:text-xs text-cyan-400/80 text-center tabular-nums leading-tight z-[1]">
                    {{ fileCaption(file) }}
                  </p>
                </div>
              }
            </div>
          }
        </div>

        <div class="shrink-0 mt-auto border-t border-cyan-800 pt-3 bg-cyan-950">
          @if (!confirmWipe) {
            <button
              type="button"
              (click)="confirmWipe = true"
              [disabled]="wiping || !hasWipeCandidates()"
              class="w-full border border-red-500/60 text-red-400 hover:bg-red-950/50 px-4 py-2 rounded cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
              <i class="fas fa-broom me-1"></i>{{ 'storageManager.wipe' | t }}
            </button>
            <p class="mt-2 text-xs text-cyan-400/70">{{ 'storageManager.wipeHint' | t }}</p>
          } @else {
            <p class="text-sm text-amber-200/90 mb-3">{{ 'storageManager.wipeWarning' | t }}</p>
            <div class="flex gap-2">
              <button
                type="button"
                (click)="confirmWipe = false"
                [disabled]="wiping"
                class="flex-1 bg-cyan-800 px-3 py-2 rounded cursor-pointer disabled:opacity-50">
                {{ 'common.cancel' | t }}
              </button>
              <button
                type="button"
                (click)="runWipe()"
                [disabled]="wiping"
                class="flex-1 border border-red-500/60 text-red-400 hover:bg-red-950/50 px-3 py-2 rounded cursor-pointer disabled:opacity-50">
                @if (wiping) {
                  <i class="fas fa-spinner fa-spin me-1"></i>
                }
                {{ 'storageManager.wipeConfirm' | t }}
              </button>
            </div>
          }
        </div>
      }
    </div>
  `
})
export class GifStoragePanelComponent implements OnInit, OnDestroy {
  loading = true;
  loadError = false;
  wiping = false;
  confirmWipe = false;
  gifs: DeviceFile[] = [];
  usedBytes = 0;
  totalBytes = 0;
  currentGif: string | null = null;
  usageTooltip = '';
  usagePercent = 0;
  usagePercentLabel = '';
  mobileRevealed: string | null = null;

  private subs = new Subscription();
  private ip = '';

  constructor(
    private wled: WledService,
    private storage: WledStorageService,
    private protection: GifProtectionService,
    private gifService: GifService,
    private notifications: WledNotificationsService,
    private busy: BusyService,
    private t: TranslocoService
  ) {}

  ngOnInit(): void {
    this.ip = this.wled.getWledIp() ?? '';
    if (!this.ip) {
      this.loading = false;
      this.loadError = true;
      return;
    }

    this.subs.add(
      this.wled.currentGif$.subscribe(name => {
        this.currentGif = name;
      })
    );

    this.subs.add(
      this.protection.protected$.subscribe(() => {
        // Trigger template refresh when locks change from gif-item or filename tiles.
        this.gifs = [...this.gifs];
      })
    );

    const ensureCatalog$: Observable<unknown> =
      this.gifService.getTotalGifCount() === 0
        ? this.gifService.loadAllGifs()
        : of(null);

    this.subs.add(
      ensureCatalog$
        .pipe(
          switchMap(() =>
            this.storage.getFilesystemInfo(this.ip).pipe(
              switchMap(fs =>
                this.storage.refreshListing(this.ip).pipe(
                  map(files => ({ files, fs }))
                )
              )
            )
          ),
          catchError(() => {
            this.loadError = true;
            return of(null);
          }),
          finalize(() => {
            this.loading = false;
          })
        )
        .subscribe(result => {
          if (!result) {
            return;
          }
          this.applyFs(result.fs);
          this.setGifs(result.files);
        })
    );
  }

  ngOnDestroy(): void {
    this.subs.unsubscribe();
  }

  catalogGif(file: DeviceFile): GifFile | undefined {
    return this.gifService.findGifById(file.name);
  }

  isProtected(filename: string): boolean {
    return this.protection.isProtected(filename);
  }

  canDelete(filename: string): boolean {
    return !this.isProtected(filename) && filename !== this.currentGif;
  }

  toggleLock(filename: string, event: Event): void {
    event.stopPropagation();
    this.protection.toggle(filename);
  }

  revealMobile(filename: string, event: Event): void {
    if (!window.matchMedia('(max-width: 639px)').matches) {
      return;
    }
    if (this.mobileRevealed !== filename) {
      event.stopPropagation();
      this.mobileRevealed = filename;
    }
  }

  fileCaption(file: DeviceFile): string {
    const sizeLabel = formatByteSize(file.size, this.t);
    const pct = this.filePercent(file.size);
    return this.t.translate('storageManager.fileCaption', {
      size: sizeLabel,
      percent: pct
    });
  }

  hasWipeCandidates(): boolean {
    return this.wipeCandidates().length > 0;
  }

  deleteOne(file: DeviceFile): void {
    if (!this.canDelete(file.name) || this.wiping) {
      return;
    }

    this.storage.deleteGif(this.ip, file.name).subscribe(ok => {
      if (ok) {
        this.removeFromLocal(file);
        this.refreshDeviceInfo();
        return;
      }
      this.notifications.gifDeleteFailed();
      this.resyncFromDevice();
    });
  }

  runWipe(): void {
    const candidates = this.wipeCandidates();
    if (candidates.length === 0 || this.wiping) {
      this.confirmWipe = false;
      return;
    }

    this.wiping = true;
    let hadFailure = false;

    const total = candidates.length;
    const deletes$ = concat(
      ...candidates.map((file, index) =>
        of(null).pipe(
          tap(() => this.busy.setStatus('busy.deleting', index + 1, total)),
          switchMap(() => this.storage.deleteGif(this.ip, file.name)),
          tap(ok => {
            if (ok) {
              this.removeFromLocal(file);
            } else {
              hadFailure = true;
            }
          })
        )
      )
    ).pipe(toArray());

    this.subs.add(
      this.busy.run(deletes$, 'busy.deleting').pipe(
        finalize(() => {
          this.wiping = false;
          this.confirmWipe = false;
        })
      ).subscribe({
        next: () => {
          if (hadFailure) {
            this.notifications.gifDeleteFailed();
            this.resyncFromDevice();
            return;
          }
          this.refreshDeviceInfo();
        },
        error: () => {
          this.notifications.gifDeleteFailed();
          this.resyncFromDevice();
        }
      })
    );
  }

  private wipeCandidates(): DeviceFile[] {
    return this.gifs.filter(
      file =>
        !!this.catalogGif(file)
        && !this.isProtected(file.name)
        && file.name !== this.currentGif
    );
  }

  private removeFromLocal(file: DeviceFile): void {
    this.gifs = this.gifs.filter(g => g.name !== file.name);
    this.usedBytes = Math.max(0, this.usedBytes - fsAllocatedBytes(file.size));
    this.refreshUsageLabels();
  }

  private refreshDeviceInfo(): void {
    this.subs.add(this.storage.getFilesystemInfo(this.ip).subscribe());
  }

  private resyncFromDevice(): void {
    this.subs.add(
      this.storage.getFilesystemInfo(this.ip).pipe(
        switchMap(fs =>
          this.storage.refreshListing(this.ip).pipe(
            map(files => ({ files, fs }))
          )
        ),
        catchError(() => of(null))
      ).subscribe(result => {
        if (!result) {
          return;
        }
        this.applyFs(result.fs);
        this.setGifs(result.files);
      })
    );
  }

  private setGifs(files: DeviceFile[]): void {
    this.gifs = files
      .filter(file => file.name.toLowerCase().endsWith('.gif'))
      .sort((a, b) => b.size - a.size);
  }

  private applyFs(fs: FilesystemInfo): void {
    this.usedBytes = Math.max(0, fs.usedKb * 1024);
    this.totalBytes = Math.max(0, fs.totalKb * 1024);
    this.refreshUsageLabels();
  }

  private refreshUsageLabels(): void {
    const usage = fsUsageFromBytes(this.usedBytes, this.totalBytes);
    this.usagePercent = usage.percent;
    this.usagePercentLabel = this.t.translate('storageManager.usagePercent', {
      percent: usage.percent
    });
    this.usageTooltip = this.t.translate('storageManager.usageTooltip', {
      used: usage.usedKb,
      total: usage.totalKb
    });
  }

  private filePercent(size: number): string {
    if (this.totalBytes <= 0 || size <= 0) {
      return '0';
    }
    const pct = (size / this.totalBytes) * 100;
    if (pct < 0.1) {
      return pct.toFixed(2);
    }
    return pct.toFixed(1);
  }
}

function formatByteSize(bytes: number, t: TranslocoService): string {
  if (!Number.isFinite(bytes) || bytes <= 0) {
    return t.translate('gif.sizeB', { value: 0 });
  }
  if (bytes < 1024) {
    return t.translate('gif.sizeB', { value: bytes });
  }
  if (bytes < 1024 * 1024) {
    const value = (bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0);
    return t.translate('gif.sizeKb', { value });
  }
  return t.translate('gif.sizeMb', {
    value: (bytes / (1024 * 1024)).toFixed(2)
  });
}
