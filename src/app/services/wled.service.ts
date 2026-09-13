import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { BehaviorSubject, forkJoin, from, Observable, of, timer } from 'rxjs';
import { catchError, concatMap, delay, finalize, map, shareReplay, switchMap, tap, toArray } from 'rxjs/operators';
import { DeviceFileExists, interpretExistsResponse } from './device-file-exists';
import { DeviceFileInventory } from './device-file-inventory';
import { GifService } from './gif.service';
import { ModalService } from './modal.service';
import { BusyService } from './busy.service';
import { FavoritesService } from './favorites.service';
import { PlaylistService } from './playlist.service';
import { HtmlModalContentComponent } from '../components/html-modal-content-component';
import {
  Playlist,
  PRESET_PREFIX,
  PRESET_SLOT_END,
  PRESET_SLOT_START
} from '../models/playlist.model';
import { GifFile } from '../models/gif.model';

export interface DevicePlaybackState {
  on: boolean;
  bri: number;
  sx: number;
  frz: boolean;
  reachable: boolean;
}

const DEFAULT_PLAYBACK_STATE: DevicePlaybackState = {
  on: false,
  bri: 128,
  sx: 128,
  frz: false,
  reachable: false
};

interface FilesystemInfo {
  usedKb: number;
  totalKb: number;
  freeBytes: number;
}

interface DeviceFile {
  name: string;
  size: number;
}

interface WledPresetEntry {
  n?: string;
  on?: boolean;
  seg?: Record<string, unknown>[];
  [key: string]: unknown;
}

type WledPresetsFile = Record<string, WledPresetEntry>;

const UPLOAD_SETTLE_MS = 300;
const UPLOAD_MAX_RETRIES = 2;
/** Extra free space to leave after ensuring room for uploads. */
const FS_HEADROOM_BYTES = 12 * 1024
/** Effect shown on the matrix while playlist GIFs are uploading. */
const UPLOAD_PLACEHOLDER_FX = 183;
const PRESETS_PATH = '/presets.json';
const SYSTEM_FILES = new Set([
  'presets.json',
  'cfg.json',
  'wsec.json',
  'presets.bak',
  'cfg.bak',
  'gifplayer.htm'
]);

@Injectable({ providedIn: 'root' })
export class WledService {
  private storedIpKey = 'wled_ip';
  private currentGifSubject = new BehaviorSubject<string | null>(null);
  currentGif$ = this.currentGifSubject.asObservable();
  private deviceStateSubject = new BehaviorSubject<DevicePlaybackState>({ ...DEFAULT_PLAYBACK_STATE });
  deviceState$ = this.deviceStateSubject.asObservable();
  private readonly inventory = new DeviceFileInventory();
  /** IP whose FS inventory was already refreshed for this connection. */
  private inventorySyncedIp: string | null = null;
  private listingInFlight = new Map<string, Observable<DeviceFile[]>>();

  constructor(
    private http: HttpClient,
    private gifService: GifService,
    private modal: ModalService,
    private busy: BusyService,
    private favoritesService: FavoritesService,
    private playlistService: PlaylistService
  ) { }

  setWledIp(ip: string) {
    localStorage.setItem(this.storedIpKey, ip);
    this.inventorySyncedIp = null;
  }

  getWledIp(): string | null {
    return localStorage.getItem(this.storedIpKey);
  }

  getCurrentGif(): string {
    return this.currentGifSubject.getValue() ?? '';
  }

  /** @deprecated Prefer refreshDeviceState — kept as alias for existing call sites. */
  updateCurrentGif(): void {
    this.refreshDeviceState();
  }

  refreshDeviceState(): void {
    const ip = this.getWledIp();
    if (!ip) {
      this.markUnreachable();
      return;
    }
    this.http.get<any>(`http://${ip}/json/state`).pipe(
      catchError((error: HttpErrorResponse) => {
        if (error.status === 0 && error.statusText == "Unknown Error") {
          console.error(error);
          this.showMixedContentWarning();
        }
        this.markUnreachable();
        return of(null);
      })
    ).subscribe(state => {
      if (!state) {
        return;
      }
      this.applyStateResponse(state);
      this.syncInventoryOnConnect(ip);
    });
  }

  setPower(on: boolean): Observable<boolean> {
    return this.postPlaybackState({ on });
  }

  setBrightness(bri: number): Observable<boolean> {
    // WLED accepts bri 0 as off, but state responses never return 0 (last on-bri).
    // Keep brightness in 1–255 so the slider does not jump after refresh.
    return this.postPlaybackState({ bri: this.clampBrightness(bri) });
  }

  setSpeed(sx: number): Observable<boolean> {
    return this.postPlaybackState({ seg: { id: 0, sx: this.clampByte(sx) } });
  }

  setFreeze(frz: boolean): Observable<boolean> {
    return this.postPlaybackState({ seg: { id: 0, frz } });
  }

  private postPlaybackState(payload: Record<string, unknown>): Observable<boolean> {
    const ip = this.getWledIp();
    if (!ip) {
      return of(false);
    }
    return this.http.post<void>(`http://${ip}/json/state`, payload).pipe(
      map(() => true),
      tap(ok => {
        if (ok) {
          this.refreshDeviceState();
        }
      }),
      catchError(() => of(false))
    );
  }

  private applyStateResponse(state: any): void {
    const seg = Array.isArray(state?.seg) ? state.seg[0] : null;
    const gif =
      seg?.n && seg.fx == 53 ? String(seg.n) : null;
    this.currentGifSubject.next(gif);

    const prev = this.deviceStateSubject.getValue();
    this.deviceStateSubject.next({
      on: typeof state?.on === 'boolean' ? state.on : prev.on,
      bri: typeof state?.bri === 'number' ? this.clampBrightness(state.bri) : prev.bri,
      sx: typeof seg?.sx === 'number' ? this.clampByte(seg.sx) : prev.sx,
      frz: typeof seg?.frz === 'boolean' ? seg.frz : prev.frz,
      reachable: true
    });
  }

  private markUnreachable(): void {
    const prev = this.deviceStateSubject.getValue();
    this.deviceStateSubject.next({ ...prev, reachable: false });
    this.inventorySyncedIp = null;
  }

  /** Refresh cached names+sizes once per successful connection, in the background. */
  private syncInventoryOnConnect(ip: string): void {
    if (this.inventorySyncedIp === ip) {
      return;
    }
    this.inventorySyncedIp = ip;
    this.listDeviceFiles(ip).subscribe();
  }

  private clampByte(value: number): number {
    return Math.max(0, Math.min(255, Math.round(value)));
  }

  private clampBrightness(value: number): number {
    return Math.max(1, Math.min(255, Math.round(value)));
  }

  playGif(filename: string): Observable<boolean> {
    const ip = this.getWledIp();
    if (!ip) {
      this.modal.open(HtmlModalContentComponent, { html: '<p class="mx-3">Configure the WLED device IP address in <i class="fas fa-cog"></i> Settings first.</p> ' });
      return of(false);
    }

    const currentFile = this.currentGifSubject.getValue();
    if (currentFile && currentFile === filename) {
      return of(false);
    }

    if (this.busy.isBusy) {
      return of(false);
    }

    const protectCurrent = currentFile ? [currentFile] : [];
    return this.busy.run(
      this.ensureGifOnDevice(ip, filename, protectCurrent).pipe(
        switchMap(result => {
          if (!result.ok) {
            this.modal.open(HtmlModalContentComponent, {
              html: result.reason === 'space'
                ? `<p class="mx-3">Not enough free space on the device for the GIF.</p>`
                : `<p class="mx-3">Failed to upload the GIF to the device.</p>`
            });
            return of(false);
          }
          const payload = {
            on: true,
            seg: {
              id: 0,
              fx: 53,
              frz: false,
              sx: 128,
              n: filename,
              ix: 0
            }
          };
          return this.http.post<void>(`http://${ip}/json/state`, payload).pipe(
            map(() => true),
            catchError(() => of(false))
          );
        }),
        tap(success => {
          if (success) {
            this.updateCurrentGif();
          }
        })
      )
    );
  }

  playPlaylist(playlist: Playlist): Observable<boolean> {
    const ip = this.getWledIp();
    if (!ip) {
      this.modal.open(HtmlModalContentComponent, { html: '<p class="mx-3">Configure the WLED device IP address in <i class="fas fa-cog"></i> Settings first.</p> ' });
      return of(false);
    }

    if (!playlist.gifs.length) {
      return of(false);
    }

    if (this.busy.isBusy) {
      return of(false);
    }

    const orderedGifs = playlist.randomize
      ? this.shuffle([...playlist.gifs])
      : [...playlist.gifs];

    const protectExtra = orderedGifs.map(g => g.file);

    return this.busy.run(this.setUploadPlaceholderEffect(ip).pipe(
      switchMap(() => this.ensureInventorySeeded(ip)),
      switchMap(() => {
        const alreadyOnDevice = orderedGifs.filter(g => this.inventory.has(ip, g.file));
        const missing = orderedGifs.filter(g => !this.inventory.has(ip, g.file));

        if (missing.length === 0) {
          return of({
            playable: orderedGifs,
            skipped: [] as GifFile[],
            toUpload: [] as GifFile[]
          });
        }

        return this.getGifSizes(missing).pipe(
          switchMap(sized => {
            const totalNeeded = sized.reduce((sum, s) => sum + s.size, 0);
            return this.getFilesystemInfo(ip).pipe(
              switchMap(fs =>
                this.ensureSpaceFor(
                  ip,
                  totalNeeded,
                  protectExtra,
                  this.inventory.files(ip),
                  fs.freeBytes
                ).pipe(
                  map(space => {
                    const { fitting } = this.pickGifsThatFit(sized, space.freeBytes);
                    const playableSet = new Set([
                      ...alreadyOnDevice.map(g => g.file),
                      ...fitting.map(g => g.file)
                    ]);
                    return {
                      playable: orderedGifs.filter(g => playableSet.has(g.file)),
                      skipped: orderedGifs.filter(g => !playableSet.has(g.file)),
                      toUpload: fitting
                    };
                  })
                )
              )
            );
          })
        );
      }),
      switchMap(({ playable, skipped, toUpload }) => {
        if (playable.length === 0) {
          this.modal.open(HtmlModalContentComponent, {
            html: '<p class="mx-3">Not enough free space on the device to play this playlist.</p>'
          });
          return of(false);
        }

        if (skipped.length > 0) {
          const names = skipped.map(g => g.file).join(', ');
          this.modal.open(HtmlModalContentComponent, {
            html: `<p class="mx-3">Some GIFs were skipped due to limited device storage: <strong>${names}</strong>. Playing ${playable.length} of ${orderedGifs.length}.</p>`
          });
        }

        const uploadStep: Observable<GifFile[]> = toUpload.length
          ? this.uploadAllGifs(ip, toUpload)
          : of([]);

        return uploadStep.pipe(
          switchMap(uploadedGifs => {
            if (toUpload.length > 0 && uploadedGifs.length === 0) {
              const onlyMissing = playable.every(g => toUpload.some(u => u.file === g.file));
              if (onlyMissing) {
                this.modal.open(HtmlModalContentComponent, {
                  html: '<p class="mx-3">Could not upload any GIF from this playlist to the device. Please try again.</p>'
                });
                return of(false);
              }
            }

            if (toUpload.length > 0 && uploadedGifs.length < toUpload.length) {
              const failed = toUpload
                .filter(g => !uploadedGifs.some(u => u.file === g.file))
                .map(g => g.file);
              this.modal.open(HtmlModalContentComponent, {
                html: `<p class="mx-3">Some uploads failed or could not be verified on the device: <strong>${failed.join(', ')}</strong>. Continuing with available GIF(s).</p>`
              });
              const failedSet = new Set(failed);
              const surviving = playable.filter(g => !failedSet.has(g.file));
              if (surviving.length === 0) {
                return of(false);
              }
              return this.startPlaylistPlayback(ip, surviving, playlist.durationSeconds);
            }

            return this.startPlaylistPlayback(ip, playable, playlist.durationSeconds);
          })
        );
      }),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 0 && error.statusText === 'Unknown Error') {
          this.showMixedContentWarning();
        }
        return of(false);
      })
    ));
  }

  private startPlaylistPlayback(
    ip: string,
    gifs: GifFile[],
    durationSeconds: number
  ): Observable<boolean> {
    return this.syncGifPresets(ip, gifs).pipe(
      switchMap(slots => {
        if (!slots) {
          return of(false);
        }

        const durTenths = durationSeconds * 10;
        return this.http.post<void>(`http://${ip}/json/state`, {
          on: true,
          playlist: {
            ps: slots,
            dur: slots.map(() => durTenths),
            repeat: 0,
            transition: 0
          }
        }).pipe(
          map(() => true),
          tap(ok => {
            if (ok) {
              this.currentGifSubject.next(gifs[0].file);
              this.refreshDeviceState();
            }
          }),
          catchError(() => of(false))
        );
      })
    );
  }

  deleteOldGif(ip: string, filename: string): Observable<Object> {
    return this.http.request('GET', `http://${ip}/edit`, {
      params: { func: 'delete', path: encodeURI(`/${filename}`) },
      responseType: 'text'
    });
  }

  private deleteDeviceFiles(ip: string, files: string[]): Observable<void> {
    if (files.length === 0) {
      return of(undefined);
    }

    return forkJoin(
      files.map(f => this.deleteOldGif(ip, f).pipe(catchError(() => of(null))))
    ).pipe(
      tap(() => this.inventory.remove(ip, files)),
      map(() => undefined)
    );
  }

  private getProtectedFilenames(extra: string[] = []): Set<string> {
    const protectedNames = new Set<string>(extra);
    for (const fav of this.favoritesService.getFavorites()) {
      protectedNames.add(fav.file);
    }
    for (const pl of this.playlistService.getPlaylists()) {
      for (const gif of pl.gifs) {
        protectedNames.add(gif.file);
      }
    }
    return protectedNames;
  }

  /**
   * Free enough space for bytesNeeded by deleting GIFs.
   * Prefers unprotected files; if that is not enough, evicts favorites/playlist GIFs
   * from the device (they stay in local favorites/playlists). protectExtra is never deleted.
   * Uses cached file sizes; confirms with one /json/info call after deletes.
   * Lists the device only if the cache has no eviction candidates and space is still short.
   */
  private ensureSpaceFor(
    ip: string,
    bytesNeeded: number,
    protectExtra: string[],
    deviceFiles: DeviceFile[],
    freeBytes: number,
    allowListFallback = true
  ): Observable<{ ok: boolean; freeBytes: number }> {
    const needed = bytesNeeded + FS_HEADROOM_BYTES;
    if (freeBytes >= needed) {
      return of({ ok: true, freeBytes });
    }

    const toDelete = this.pickFilesToFreeSpace(deviceFiles, protectExtra, needed - freeBytes);

    if (toDelete.length === 0) {
      if (allowListFallback) {
        return this.listDeviceFiles(ip).pipe(
          switchMap(files =>
            this.getFilesystemInfo(ip).pipe(
              switchMap(fs =>
                this.ensureSpaceFor(ip, bytesNeeded, protectExtra, files, fs.freeBytes, false)
              )
            )
          )
        );
      }
      return of({ ok: false, freeBytes });
    }

    return this.deleteDeviceFiles(ip, toDelete).pipe(
      switchMap(() => this.getFilesystemInfo(ip)),
      map(fs => ({
        ok: fs.freeBytes >= needed,
        freeBytes: fs.freeBytes
      }))
    );
  }

  /**
   * Unprotected GIFs first (largest first), then favorites/playlist GIFs.
   * Never deletes names in protectExtra (the file being uploaded and the one currently playing).
   */
  private pickFilesToFreeSpace(
    deviceFiles: DeviceFile[],
    protectExtra: string[],
    bytesShort: number
  ): string[] {
    const first = this.pickGifDeletions(
      deviceFiles,
      this.getProtectedFilenames(protectExtra),
      bytesShort
    );
    if (first.freed >= bytesShort) {
      return first.names;
    }

    const second = this.pickGifDeletions(
      deviceFiles,
      new Set([...protectExtra, ...first.names]),
      bytesShort - first.freed
    );
    return first.names.concat(second.names);
  }

  private pickGifDeletions(
    deviceFiles: DeviceFile[],
    skip: Set<string>,
    bytesShort: number
  ): { names: string[]; freed: number } {
    const candidates = deviceFiles
      .filter(f => this.isGifFilename(f.name) && !skip.has(f.name))
      .sort((a, b) => b.size - a.size);

    const names: string[] = [];
    let freed = 0;
    for (const file of candidates) {
      if (freed >= bytesShort) break;
      names.push(file.name);
      freed += file.size;
    }
    return { names, freed };
  }

  /**
   * Ensure a GIF is present on the device: skip upload if cached, otherwise free space and upload.
   * Eviction uses cached sizes. Lists the FS only to seed an empty cache (or as space fallback).
   */
  private ensureGifOnDevice(
    ip: string,
    filename: string,
    protectExtra: string[] = []
  ): Observable<{ ok: boolean; reason?: 'space' | 'upload' }> {
    if (this.inventory.has(ip, filename)) {
      return of({ ok: true as const });
    }

    return this.deviceFileExists(ip, filename).pipe(
      switchMap(exists => {
        if (exists === 'yes') {
          this.inventory.add(ip, filename, 0);
          return of({ ok: true as const });
        }

        return this.ensureInventorySeeded(ip).pipe(
          switchMap(() => {
            if (this.inventory.has(ip, filename)) {
              return of({ ok: true as const });
            }

            return this.getGifSize(filename).pipe(
              switchMap(size => {
                if (size <= 0) {
                  return of({ ok: false as const, reason: 'upload' as const });
                }

                return this.getFilesystemInfo(ip).pipe(
                  switchMap(fs =>
                    this.ensureSpaceFor(
                      ip,
                      size,
                      [filename, ...protectExtra],
                      this.inventory.files(ip),
                      fs.freeBytes
                    ).pipe(
                      switchMap(space => {
                        if (!space.ok) {
                          return of({ ok: false as const, reason: 'space' as const });
                        }
                        return this.uploadGifFile(ip, filename).pipe(
                          map(result =>
                            result.ok
                              ? { ok: true as const }
                              : { ok: false as const, reason: 'upload' as const }
                          )
                        );
                      })
                    )
                  )
                );
              })
            );
          })
        );
      })
    );
  }

  private getFilesystemInfo(ip: string): Observable<FilesystemInfo> {
    return this.http.get<any>(`http://${ip}/json/info`).pipe(
      map(info => {
        const usedKb = info.fs?.u ?? 0;
        const totalKb = info.fs?.t ?? 0;
        return {
          usedKb,
          totalKb,
          freeBytes: Math.max(0, (totalKb - usedKb) * 1024)
        };
      }),
      catchError((error: HttpErrorResponse) => {
        if (error.status === 0 && error.statusText === 'Unknown Error') {
          this.showMixedContentWarning();
        }
        return of({ usedKb: 0, totalKb: 0, freeBytes: 0 });
      })
    );
  }

  private getGifSize(filename: string): Observable<number> {
    return from(
      this.gifService.fetchGifBlob(filename)
        .then(blob => blob.size)
        .catch(() => 0)
    );
  }

  private getGifSizes(gifs: GifFile[]): Observable<{ gif: GifFile; size: number }[]> {
    return from(gifs).pipe(
      concatMap(gif => this.getGifSize(gif.file).pipe(map(size => ({ gif, size })))),
      toArray()
    );
  }

  private pickGifsThatFit(
    sized: { gif: GifFile; size: number }[],
    freeBytes: number
  ): { fitting: GifFile[]; skipped: GifFile[] } {
    const fitting: GifFile[] = [];
    const skipped: GifFile[] = [];
    let remaining = Math.max(0, freeBytes - FS_HEADROOM_BYTES);

    for (const { gif, size } of sized) {
      if (size > 0 && size <= remaining) {
        fitting.push(gif);
        remaining -= size;
      } else {
        skipped.push(gif);
      }
    }

    return { fitting, skipped };
  }

  /** Upload all GIFs sequentially. Trusts the device UPLOADED response (no FS listing). */
  private uploadAllGifs(ip: string, gifs: GifFile[]): Observable<GifFile[]> {
    return this.uploadGifBatch(ip, gifs);
  }

  private uploadGifBatch(ip: string, gifs: GifFile[]): Observable<GifFile[]> {
    if (gifs.length === 0) {
      return of([]);
    }

    return from(gifs).pipe(
      concatMap(gif =>
        this.uploadGifFile(ip, gif.file).pipe(
          switchMap(result => {
            if (result.ok) {
              return of(gif).pipe(delay(UPLOAD_SETTLE_MS));
            }
            return of(null);
          })
        )
      ),
      toArray(),
      map(results => results.filter((g): g is GifFile => g !== null))
    );
  }

  private fetchPresetsJson(ip: string): Observable<WledPresetsFile> {
    return this.http.get<WledPresetsFile>(`http://${ip}${PRESETS_PATH}`).pipe(
      map(data => (data && typeof data === 'object' ? { ...data } : { '0': {} })),
      catchError(() => of({ '0': {} } as WledPresetsFile))
    );
  }

  private uploadPresetsJson(ip: string, presets: WledPresetsFile): Observable<boolean> {
    const blob = new Blob([JSON.stringify(presets)], { type: 'application/json' });
    const formData = new FormData();
    formData.append('data', blob, PRESETS_PATH);

    return from(
      fetch(`http://${ip}/upload`, {
        method: 'POST',
        body: formData
      })
    ).pipe(
      switchMap(response =>
        from(response.text()).pipe(
          map(text => ({ response, text }))
        )
      ),
      map(({ response, text }) => {
        const ok = response.ok && /UPLOADED/i.test(text);
        if (!ok) {
          console.warn('presets.json upload failed:', response.status, text);
        }
        return ok;
      }),
      catchError(err => {
        console.warn('presets.json upload error:', err);
        return of(false);
      })
    );
  }

  private removeGifplPresets(presets: WledPresetsFile): WledPresetsFile {
    const result: WledPresetsFile = { ...presets };
    for (const key of Object.keys(result)) {
      const entry = result[key];
      const name = typeof entry?.n === 'string' ? entry.n : '';
      if (name.startsWith(PRESET_PREFIX)) {
        delete result[key];
      }
    }
    return result;
  }

  private isSlotFree(presets: WledPresetsFile, slot: number): boolean {
    const entry = presets[String(slot)];
    if (entry == null) return true;
    return Object.keys(entry).length === 0;
  }

  private countFreeSlots(presets: WledPresetsFile): number {
    let free = 0;
    for (let slot = PRESET_SLOT_START; slot <= PRESET_SLOT_END; slot++) {
      if (this.isSlotFree(presets, slot)) {
        free++;
      }
    }
    return free;
  }

  private assignPresetSlots(presets: WledPresetsFile, count: number): number[] {
    const slots: number[] = [];
    for (let slot = PRESET_SLOT_START; slot <= PRESET_SLOT_END && slots.length < count; slot++) {
      if (this.isSlotFree(presets, slot)) {
        slots.push(slot);
      }
    }
    return slots;
  }

  private buildGifPreset(
    filename: string,
    slot: number,
    segTemplate: Record<string, unknown> | null
  ): WledPresetEntry {
    const seg: Record<string, unknown> = {
      id: 0,
      fx: 53,
      frz: false,
      sx: 128,
      ix: 0,
      n: filename
    };

    if (segTemplate) {
      if (typeof segTemplate['start'] === 'number') seg['start'] = segTemplate['start'];
      if (typeof segTemplate['stop'] === 'number') seg['stop'] = segTemplate['stop'];
      if (typeof segTemplate['len'] === 'number') seg['len'] = segTemplate['len'];
    }

    return {
      n: `${PRESET_PREFIX}${slot}`,
      on: true,
      seg: [seg]
    };
  }

  private getSegment0Template(ip: string): Observable<Record<string, unknown> | null> {
    return this.http.get<any>(`http://${ip}/json/state`).pipe(
      map(state => {
        const seg = Array.isArray(state?.seg) ? state.seg[0] : null;
        return seg && typeof seg === 'object' ? seg as Record<string, unknown> : null;
      }),
      catchError(() => of(null))
    );
  }

  /**
   * Sync gifpl-* presets into presets.json without activating each GIF.
   * Returns slot IDs on success, or null if aborted (not enough slots / upload failed).
   */
  private syncGifPresets(ip: string, gifs: GifFile[]): Observable<number[] | null> {
    return this.fetchPresetsJson(ip).pipe(
      switchMap(presets => {
        const cleaned = this.removeGifplPresets(presets);
        const freeSlots = this.countFreeSlots(cleaned);

        if (freeSlots < gifs.length) {
          this.modal.open(HtmlModalContentComponent, {
            html: '<p class="mx-3">Cannot play this playlist: not enough free preset slots on the WLED device. Free some presets (or reduce playlist size) and try again.</p>'
          });
          return of(null);
        }

        return this.getSegment0Template(ip).pipe(
          switchMap(segTemplate => {
            const slots = this.assignPresetSlots(cleaned, gifs.length);
            const next: WledPresetsFile = { ...cleaned };

            gifs.forEach((gif, index) => {
              const slot = slots[index];
              next[String(slot)] = this.buildGifPreset(gif.file, slot, segTemplate);
            });

            return this.uploadPresetsJson(ip, next).pipe(
              map(ok => {
                if (!ok) {
                  this.modal.open(HtmlModalContentComponent, {
                    html: '<p class="mx-3">Failed to update presets on the WLED device. Please try again.</p>'
                  });
                  return null;
                }
                return slots;
              })
            );
          })
        );
      })
    );
  }

  private uploadGifFile(ip: string, filename: string, attempt = 0): Observable<{ ok: boolean }> {
    return from(
      this.gifService.fetchGifBlob(filename).then(blob => {
        const formData = new FormData();
        formData.append('data', blob, '/' + filename);
        return fetch(`http://${ip}/upload`, {
          method: 'POST',
          body: formData
        }).then(async response => ({
          response,
          text: await response.text(),
          size: blob.size
        }));
      })
    ).pipe(
      switchMap(({ response, text, size }) => {
        const uploaded = response.ok && /UPLOADED/i.test(text);
        if (!uploaded) {
          if (attempt < UPLOAD_MAX_RETRIES) {
            return timer(500).pipe(
              switchMap(() => this.uploadGifFile(ip, filename, attempt + 1))
            );
          }
          console.warn(`Upload failed for ${filename}:`, response.status, text);
          return of({ ok: false });
        }
        this.inventory.add(ip, filename, size);
        return of({ ok: true });
      }),
      catchError(err => {
        console.warn(`Upload error for ${filename}:`, err);
        if (attempt < UPLOAD_MAX_RETRIES) {
          return timer(500).pipe(
            switchMap(() => this.uploadGifFile(ip, filename, attempt + 1))
          );
        }
        return of({ ok: false });
      })
    );
  }

  /** Cheap existence check: new WLED editor 404 vs 400 Invalid function. Never downloads the file. */
  private deviceFileExists(ip: string, filename: string): Observable<DeviceFileExists> {
    const path = filename.startsWith('/') ? filename : `/${filename}`;
    return this.http.get(`http://${ip}/edit`, {
      params: { func: 'exists', path },
      responseType: 'text',
      observe: 'response'
    }).pipe(
      map(res => interpretExistsResponse(res.status, res.body)),
      catchError((err: HttpErrorResponse) =>
        of(interpretExistsResponse(err.status, typeof err.error === 'string' ? err.error : ''))
      )
    );
  }

  /** One listing to populate cached names+sizes. No-op once the inventory has been seeded. */
  private ensureInventorySeeded(ip: string): Observable<void> {
    if (this.inventory.isSeeded(ip)) {
      return of(undefined);
    }
    return this.listDeviceFiles(ip).pipe(map(() => undefined));
  }

  private listDeviceFiles(ip: string): Observable<DeviceFile[]> {
    const inFlight = this.listingInFlight.get(ip);
    if (inFlight) {
      return inFlight;
    }

    const request$ = this.http.get<unknown>(`http://${ip}/edit`, {
      params: { list: '/' },
      responseType: 'json' as 'json'
    }).pipe(
      map(data => this.parseFileList(data)),
      tap(files => this.inventory.replace(ip, files)),
      catchError(() =>
        this.http.get(`http://${ip}/edit?list=/`, { responseType: 'text' }).pipe(
          map(text => {
            try {
              return this.parseFileList(JSON.parse(text));
            } catch {
              return null;
            }
          }),
          tap(files => {
            if (files) {
              this.inventory.replace(ip, files);
            }
          }),
          map(files => files ?? []),
          catchError(() => of([]))
        )
      ),
      finalize(() => this.listingInFlight.delete(ip)),
      shareReplay({ bufferSize: 1, refCount: false })
    );

    this.listingInFlight.set(ip, request$);
    return request$;
  }

  private parseFileList(data: unknown): DeviceFile[] {
    if (!Array.isArray(data)) return [];

    const files: DeviceFile[] = [];
    for (const entry of data) {
      if (!entry || typeof entry !== 'object' || !('name' in entry)) continue;

      const raw = entry as { name: string; size?: number; type?: string };
      if (raw.type && raw.type !== 'file') continue;

      const name = String(raw.name).replace(/^\//, '');
      if (!name || SYSTEM_FILES.has(name.toLowerCase())) continue;

      files.push({
        name,
        size: typeof raw.size === 'number' ? raw.size : 0
      });
    }
    return files;
  }

  private isGifFilename(name: string): boolean {
    return name.toLowerCase().endsWith('.gif');
  }

  private setUploadPlaceholderEffect(ip: string): Observable<void> {
    return this.http.post<void>(`http://${ip}/json/state`, {
      on: true,
      seg: [{ id: 0, fx: UPLOAD_PLACEHOLDER_FX }]
    }).pipe(
      map(() => undefined),
      catchError(() => of(undefined))
    );
  }

  private shuffle<T>(arr: T[]): T[] {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  showMixedContentWarning() {
    const html = `
      <p class="text-2xl">Oops! 😕</p>
      <p>The request couldn't reach your device. Please double-check that the IP address is correct and your device is reachable. If you keep receiving this error, it is likely caused by the mixed-content security policy.</p>
      <p class="mt-2 text-lg">❓ What now?</p>
      <p>You can try disabling this policy clicking on the site-settings icon (on the left of the URL top bar) > Site settings > Insecure content > Allow, and then refresh the page.</p>
      <p class="mt-2 text-lg">Why is it blocked? Is it safe to allow the content?</p>
      <p>As you are loading this application from a secure HTTPS context (GitHub Pages) and it is trying to reach your WLED device in an insecure HTTP context (it does not have a SSL certificate), the browser blocks the requests the application make to the device. Disabling this feature you are allowing the application to reach your device. Is is safe in this context, but you should not be doing it everywhere if you don't know what if could affect.</p>
    `;
    return this.modal.open(HtmlModalContentComponent, { html });
  }
}
