import { Injectable } from '@angular/core';
import { combineLatest, Observable, of } from 'rxjs';
import { catchError, map, switchMap, tap } from 'rxjs/operators';
import { BusyService } from './busy.service';
import { isMixedContentError, requestSucceeded, WledApiService } from './wled-api.service';
import { WledConnectionService } from './wled-connection.service';
import { WledDeviceStateService } from './wled-device-state.service';
import { SizedGif, WledGifTransferService } from './wled-gif-transfer.service';
import { WledNotificationsService } from './wled-notifications.service';
import { WledPresetsService } from './wled-presets.service';
import { WledStorageService } from './wled-storage.service';
import { GifFile } from '../models/gif.model';
import { Playlist } from '../models/playlist.model';
import {
  DEFAULT_SEGMENT_SPEED,
  DevicePlaybackState,
  DeviceStatusView,
  GIF_EFFECT_ID,
  UPLOAD_PLACEHOLDER_EFFECT_ID
} from '../models/wled.model';

/** What the device can play from a playlist once storage limits are taken into account. */
interface PlaylistPlan {
  playable: GifFile[];
  skipped: GifFile[];
  toUpload: GifFile[];
}

/**
 * Entry point the UI uses to drive the WLED device.
 *
 * It only orchestrates: the device connection, transport, filesystem, uploads, presets and
 * user messages each live in their own service.
 */
@Injectable({ providedIn: 'root' })
export class WledService {
  readonly currentGif$: Observable<string | null>;
  readonly deviceState$: Observable<DevicePlaybackState>;
  readonly deviceStatus$: Observable<DeviceStatusView>;

  constructor(
    private api: WledApiService,
    private connection: WledConnectionService,
    private state: WledDeviceStateService,
    private storage: WledStorageService,
    private transfer: WledGifTransferService,
    private presets: WledPresetsService,
    private notifications: WledNotificationsService,
    private busy: BusyService
  ) {
    this.currentGif$ = this.state.currentGif$;
    this.deviceState$ = this.state.deviceState$;
    this.deviceStatus$ = combineLatest([
      this.state.deviceState$,
      this.storage.deviceInfo$
    ]).pipe(
      map(([state, info]) => {
        const hasIp = !!this.connection.ip;
        const reachable = hasIp && state.reachable;
        return {
          hasIp,
          reachable,
          name: reachable ? info?.name ?? null : null,
          version: reachable && info?.version ? info.version : null,
          fs: reachable && info && info.fs.totalKb > 0 ? info.fs : null
        };
      })
    );
  }

  getWledIp(): string | null {
    return this.connection.ip;
  }

  setWledIp(ip: string): void {
    this.connection.setIp(ip);
    this.storage.resetConnectionSync();
  }

  clearWledIp(): void {
    this.connection.clearIp();
    this.storage.resetConnectionSync();
  }

  refreshDeviceState(): void {
    this.state.refresh().subscribe();
  }

  setPower(on: boolean): Observable<boolean> {
    return this.state.setPower(on);
  }

  setBrightness(bri: number): Observable<boolean> {
    return this.state.setBrightness(bri);
  }

  setSpeed(sx: number): Observable<boolean> {
    return this.state.setSpeed(sx);
  }

  setFreeze(frz: boolean): Observable<boolean> {
    return this.state.setFreeze(frz);
  }

  /** Uploads the GIF if the device does not have it yet, then plays it. */
  playGif(filename: string): Observable<boolean> {
    const ip = this.requireIp();
    if (!ip || this.busy.isBusy) {
      return of(false);
    }

    const playing = this.state.currentGif;
    if (playing === filename) {
      return of(false);
    }

    return this.busy.run(
      this.transfer.ensureOnDevice(ip, filename, playing ? [playing] : []).pipe(
        switchMap(delivery => {
          if (!delivery.ok) {
            if (delivery.reason === 'space') {
              this.notifications.notEnoughSpaceForGif();
            } else {
              this.notifications.gifUploadFailed();
            }
            return of(false);
          }
          return this.startGif(ip, filename);
        }),
        switchMap(success => this.afterPlayback(ip, success))
      )
    );
  }

  /** Makes room for as many playlist GIFs as fit, uploads them and starts the playlist. */
  playPlaylist(playlist: Playlist): Observable<boolean> {
    const ip = this.requireIp();
    if (!ip || this.busy.isBusy || playlist.gifs.length === 0) {
      return of(false);
    }

    const gifs = playlist.randomize ? shuffle(playlist.gifs) : [...playlist.gifs];

    return this.busy.run(
      this.showUploadPlaceholder(ip).pipe(
        switchMap(() => this.storage.ensureSeeded(ip)),
        switchMap(() => this.planPlaylist(ip, gifs)),
        switchMap(plan => this.runPlaylistPlan(ip, plan, gifs.length, playlist.durationSeconds)),
        catchError(error => {
          if (isMixedContentError(error)) {
            this.notifications.mixedContentBlocked();
          }
          return of(false);
        })
      ),
      'busy.preparing'
    );
  }

  private requireIp(): string | null {
    const ip = this.connection.ip;
    if (!ip) {
      this.notifications.missingDeviceIp();
    }
    return ip;
  }

  /** Refresh the legend, then the playback state, so the device never sees two requests at once. */
  private afterPlayback(ip: string, success: boolean): Observable<boolean> {
    if (!success) {
      return of(false);
    }
    return this.storage.getFilesystemInfo(ip).pipe(
      switchMap(() => this.state.refresh()),
      map(() => true)
    );
  }

  private startGif(ip: string, filename: string): Observable<boolean> {
    return this.api.setState(ip, {
      on: true,
      seg: {
        id: 0,
        fx: GIF_EFFECT_ID,
        frz: false,
        sx: DEFAULT_SEGMENT_SPEED,
        n: filename,
        ix: 0
      }
    }).pipe(requestSucceeded);
  }

  /** Splits the playlist into what is already playable, what must be uploaded and what does not fit. */
  private planPlaylist(ip: string, gifs: GifFile[]): Observable<PlaylistPlan> {
    const onDevice = gifs.filter(gif => this.storage.has(ip, gif.file));
    const missing = gifs.filter(gif => !this.storage.has(ip, gif.file));
    if (missing.length === 0) {
      return of({ playable: gifs, skipped: [], toUpload: [] });
    }

    // No playlist GIF may be evicted to make room for the others.
    const protectExtra = gifs.map(gif => gif.file);

    return this.transfer.measure(missing).pipe(
      switchMap(sized =>
        this.storage.ensureSpaceFor(ip, totalSize(sized), protectExtra).pipe(
          map(space => {
            const { fitting } = this.transfer.selectFitting(sized, space.freeBytes);
            const playableFiles = new Set([
              ...onDevice.map(gif => gif.file),
              ...fitting.map(gif => gif.file)
            ]);
            return {
              playable: gifs.filter(gif => playableFiles.has(gif.file)),
              skipped: gifs.filter(gif => !playableFiles.has(gif.file)),
              toUpload: fitting
            };
          })
        )
      )
    );
  }

  private runPlaylistPlan(
    ip: string,
    plan: PlaylistPlan,
    totalGifs: number,
    durationSeconds: number
  ): Observable<boolean> {
    if (plan.playable.length === 0) {
      this.notifications.playlistOutOfSpace();
      return of(false);
    }

    if (plan.skipped.length > 0) {
      this.notifications.playlistGifsSkipped(
        plan.skipped.map(gif => gif.file),
        plan.playable.length,
        totalGifs
      );
    }

    if (plan.toUpload.length === 0) {
      return this.startPlaylist(ip, plan.playable, durationSeconds);
    }

    return this.transfer.uploadAll(ip, plan.toUpload).pipe(
      switchMap(uploaded => {
        this.busy.setStatus('busy.preparing');
        const failed = plan.toUpload
          .filter(gif => !uploaded.some(u => u.file === gif.file))
          .map(gif => gif.file);

        if (failed.length === 0) {
          return this.startPlaylist(ip, plan.playable, durationSeconds);
        }

        const nothingWasOnDevice = plan.playable.every(gif =>
          plan.toUpload.some(u => u.file === gif.file)
        );
        if (uploaded.length === 0 && nothingWasOnDevice) {
          this.notifications.playlistUploadsFailed();
          return of(false);
        }

        this.notifications.playlistUploadsPartiallyFailed(failed);
        const surviving = plan.playable.filter(gif => !failed.includes(gif.file));
        return surviving.length > 0
          ? this.startPlaylist(ip, surviving, durationSeconds)
          : of(false);
      })
    );
  }

  private startPlaylist(
    ip: string,
    gifs: GifFile[],
    durationSeconds: number
  ): Observable<boolean> {
    return this.presets.syncGifPresets(ip, gifs).pipe(
      switchMap(sync => {
        if (!sync.ok) {
          if (sync.reason === 'slots') {
            this.notifications.notEnoughPresetSlots();
          } else {
            this.notifications.presetsUpdateFailed();
          }
          return of(false);
        }

        const durationTenths = durationSeconds * 10;
        return this.api.setState(ip, {
          on: true,
          playlist: {
            ps: sync.slots,
            dur: sync.slots.map(() => durationTenths),
            repeat: 0,
            transition: 0
          }
        }).pipe(
          requestSucceeded,
          tap(ok => {
            if (ok) {
              this.state.setCurrentGif(gifs[0].file);
            }
          }),
          switchMap(ok => this.afterPlayback(ip, ok))
        );
      })
    );
  }

  /** Something visible on the matrix while the playlist GIFs are being uploaded. */
  private showUploadPlaceholder(ip: string): Observable<boolean> {
    return this.api.setState(ip, {
      on: true,
      seg: [{ id: 0, fx: UPLOAD_PLACEHOLDER_EFFECT_ID }]
    }).pipe(requestSucceeded);
  }
}

function totalSize(sized: SizedGif[]): number {
  return sized.reduce((sum, entry) => sum + entry.size, 0);
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
