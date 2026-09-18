import { Injectable } from '@angular/core';
import { BehaviorSubject, from, Observable, of } from 'rxjs';
import { catchError, concatMap, finalize, map, shareReplay, switchMap, tap, toArray } from 'rxjs/operators';
import { BusyService } from './busy.service';
import { DeviceFileInventory } from './device-file-inventory';
import { FavoritesService } from './favorites.service';
import { GifProtectionService } from './gif-protection.service';
import { GifService } from './gif.service';
import { PlaylistService } from './playlist.service';
import { isMixedContentError, WledApiService } from './wled-api.service';
import { WledNotificationsService } from './wled-notifications.service';
import { DeviceFile, DeviceInfo, FilesystemInfo } from '../models/wled.model';

/** Extra free space to leave after making room for an upload. */
export const FS_HEADROOM_BYTES = 12 * 1024;

/**
 * LittleFS allocation unit on typical WLED builds (ESP32 default; ESP8266 LittleFS
 * minimum). File listings report logical size; `usedBytes()` counts whole blocks.
 */
export const FS_BLOCK_SIZE_BYTES = 4096;

/** Bytes the device actually frees when a file of `size` is deleted. */
export function fsAllocatedBytes(size: number, blockSize = FS_BLOCK_SIZE_BYTES): number {
  if (!Number.isFinite(size) || size <= 0) {
    return 0;
  }
  return Math.ceil(size / blockSize) * blockSize;
}

const NO_FILESYSTEM_INFO: FilesystemInfo = { usedKb: 0, totalKb: 0, freeBytes: 0 };

/** Percent (one decimal) and KB totals, matching the storage manager labels. */
export function fsUsageParts(fs: FilesystemInfo): {
  usedKb: number;
  totalKb: number;
  percent: number;
} {
  return fsUsageFromBytes(Math.max(0, fs.usedKb * 1024), Math.max(0, fs.totalKb * 1024));
}

export function fsUsageFromBytes(usedBytes: number, totalBytes: number): {
  usedKb: number;
  totalKb: number;
  percent: number;
} {
  const used = Math.max(0, usedBytes);
  const total = Math.max(0, totalBytes);
  const percent =
    total > 0
      ? Math.min(100, Math.round((used / total) * 1000) / 10)
      : 0;
  return {
    usedKb: Math.round(used / 1024),
    totalKb: Math.round(total / 1024),
    percent
  };
}

export interface SpaceCheck {
  ok: boolean;
  freeBytes: number;
}

/**
 * Knows what lives on the device filesystem and how to make room there.
 *
 * The inventory (names + sizes, cached per IP) is the source of truth so that playing a
 * GIF costs no listing request. The device is only listed to seed an empty cache, or as a
 * last resort when the cache offers nothing to evict.
 */
@Injectable({ providedIn: 'root' })
export class WledStorageService {
  private readonly inventory = new DeviceFileInventory();
  /** IP whose inventory was already refreshed for this connection. */
  private syncedIp: string | null = null;
  private readonly listingInFlight = new Map<string, Observable<DeviceFile[]>>();
  private readonly deviceInfoSubject = new BehaviorSubject<DeviceInfo | null>(null);
  readonly deviceInfo$ = this.deviceInfoSubject.asObservable();

  constructor(
    private api: WledApiService,
    private notifications: WledNotificationsService,
    private favoritesService: FavoritesService,
    private playlistService: PlaylistService,
    private protection: GifProtectionService,
    private gifService: GifService,
    private busy: BusyService
  ) { }

  has(ip: string, filename: string): boolean {
    return this.inventory.has(ip, filename);
  }

  add(ip: string, filename: string, size: number): void {
    this.inventory.add(ip, filename, size);
  }

  /** Cached device files for the IP (no network). */
  cachedFiles(ip: string): DeviceFile[] {
    return this.inventory.files(ip);
  }

  /** Cached `.gif` files only. */
  cachedGifs(ip: string): DeviceFile[] {
    return this.inventory.files(ip).filter(file => isGifFilename(file.name));
  }

  /** Full device listing; refreshes the inventory cache. */
  refreshListing(ip: string): Observable<DeviceFile[]> {
    return this.listFiles(ip);
  }

  /**
   * Delete a single GIF from the device. Returns true only when WLED accepts the delete.
   * Does not call the API when the file is hard-protected. Does not re-list on success —
   * callers update their UI from the inventory/cache.
   */
  deleteGif(ip: string, filename: string): Observable<boolean> {
    if (!filename || this.protection.isProtected(filename)) {
      return of(false);
    }

    return this.api.deleteFile(ip, filename).pipe(
      tap(() => this.inventory.remove(ip, [filename])),
      map(() => true),
      catchError(() => of(false))
    );
  }

  /** Device identity and FS usage first, then the file listing, once per connection. */
  syncOnConnect(ip: string): Observable<void> {
    if (this.syncedIp === ip) {
      return of(undefined);
    }
    this.syncedIp = ip;
    return this.getFilesystemInfo(ip).pipe(
      switchMap(() => this.listFiles(ip)),
      map(() => undefined)
    );
  }

  /** Called when the device drops off, so the next connection refreshes the listing again. */
  resetConnectionSync(): void {
    this.syncedIp = null;
    this.deviceInfoSubject.next(null);
  }

  /** One listing to populate cached names + sizes. No-op once the inventory has been seeded. */
  ensureSeeded(ip: string): Observable<void> {
    if (this.inventory.isSeeded(ip)) {
      return of(undefined);
    }
    return this.listFiles(ip).pipe(map(() => undefined));
  }

  getFilesystemInfo(ip: string): Observable<FilesystemInfo> {
    return this.api.getInfo(ip).pipe(
      tap(info => this.deviceInfoSubject.next(info)),
      map(info => info.fs),
      catchError(error => {
        if (isMixedContentError(error)) {
          this.notifications.mixedContentBlocked();
        }
        return of(NO_FILESYSTEM_INFO);
      })
    );
  }

  /**
   * Free enough space for `bytesNeeded` by deleting GIFs, and report the resulting free space.
   *
   * Only catalog GIFs (files this app can play) are deleted. Unprotected ones go first; if
   * that is not enough, favorites and playlist GIFs are evicted from the device (they stay
   * in the local favorites/playlists). Names in `protectExtra` and user-locked GIFs are
   * never deleted. GIFs from other sources on the device are left alone.
   */
  ensureSpaceFor(ip: string, bytesNeeded: number, protectExtra: string[]): Observable<SpaceCheck> {
    return this.ensureCatalog().pipe(
      switchMap(() => this.getFilesystemInfo(ip)),
      switchMap(fs =>
        this.freeSpace(ip, bytesNeeded, protectExtra, this.inventory.files(ip), fs.freeBytes, true)
      )
    );
  }

  /** Load the GIF catalog once so eviction can tell app files from foreign ones. */
  private ensureCatalog(): Observable<void> {
    if (this.gifService.getTotalGifCount() > 0) {
      return of(undefined);
    }
    return this.gifService.loadAllGifs().pipe(map(() => undefined));
  }

  private freeSpace(
    ip: string,
    bytesNeeded: number,
    protectExtra: string[],
    deviceFiles: DeviceFile[],
    freeBytes: number,
    allowListFallback: boolean
  ): Observable<SpaceCheck> {
    const needed = bytesNeeded + FS_HEADROOM_BYTES;
    if (freeBytes >= needed) {
      return of({ ok: true, freeBytes });
    }

    const toDelete = this.pickFilesToDelete(deviceFiles, protectExtra, needed - freeBytes);
    if (toDelete.length === 0) {
      return allowListFallback
        ? this.retryWithFreshListing(ip, bytesNeeded, protectExtra)
        : of({ ok: false, freeBytes });
    }

    return this.deleteFiles(ip, toDelete).pipe(
      switchMap(() => this.getFilesystemInfo(ip)),
      map(fs => ({ ok: fs.freeBytes >= needed, freeBytes: fs.freeBytes }))
    );
  }

  /** The cache had nothing to evict: list the device once and try again with real data. */
  private retryWithFreshListing(
    ip: string,
    bytesNeeded: number,
    protectExtra: string[]
  ): Observable<SpaceCheck> {
    return this.listFiles(ip).pipe(
      switchMap(files =>
        this.getFilesystemInfo(ip).pipe(
          switchMap(fs => this.freeSpace(ip, bytesNeeded, protectExtra, files, fs.freeBytes, false))
        )
      )
    );
  }

  private deleteFiles(ip: string, files: string[]): Observable<void> {
    if (files.length === 0) {
      return of(undefined);
    }

    return from(files).pipe(
      concatMap((file, index) => {
        this.busy.setStatus('busy.deleting', index + 1, files.length);
        return this.api.deleteFile(ip, file).pipe(
          tap(() => this.inventory.remove(ip, [file])),
          catchError(() => of(null))
        );
      }),
      toArray(),
      map(() => undefined)
    );
  }

  /**
   * Soft pass: skip favorites, playlists, locks, and protectExtra (largest first).
   * Hard pass: may evict favorites/playlists, but never locks or protectExtra.
   * Non-catalog GIFs are never candidates.
   */
  private pickFilesToDelete(
    deviceFiles: DeviceFile[],
    protectExtra: string[],
    bytesShort: number
  ): string[] {
    const hardProtect = this.getHardProtectedFilenames(protectExtra);
    const softProtect = this.getSoftProtectedFilenames(hardProtect);

    const unprotected = this.pickLargestGifs(deviceFiles, softProtect, bytesShort);
    if (unprotected.freed >= bytesShort) {
      return unprotected.names;
    }

    const evicted = this.pickLargestGifs(
      deviceFiles,
      new Set([...hardProtect, ...unprotected.names]),
      bytesShort - unprotected.freed
    );
    return unprotected.names.concat(evicted.names);
  }

  private pickLargestGifs(
    deviceFiles: DeviceFile[],
    skip: Set<string>,
    bytesShort: number
  ): { names: string[]; freed: number } {
    const candidates = deviceFiles
      .filter(file =>
        isGifFilename(file.name)
        && this.gifService.isCatalogGif(file.name)
        && !skip.has(file.name)
      )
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

  /** Never deleted by eviction: protectExtra + user locks. */
  private getHardProtectedFilenames(extra: string[]): Set<string> {
    const protectedNames = new Set<string>(extra);
    for (const name of this.protection.getProtected()) {
      protectedNames.add(name);
    }
    return protectedNames;
  }

  /** Prefer-keep set for the first eviction pass. */
  private getSoftProtectedFilenames(hardProtect: Set<string>): Set<string> {
    const protectedNames = new Set<string>(hardProtect);
    for (const favorite of this.favoritesService.getFavorites()) {
      protectedNames.add(favorite.file);
    }
    for (const playlist of this.playlistService.getPlaylists()) {
      for (const gif of playlist.gifs) {
        protectedNames.add(gif.file);
      }
    }
    return protectedNames;
  }

  /** Lists the device and refreshes the cache. Concurrent callers share one request. */
  private listFiles(ip: string): Observable<DeviceFile[]> {
    const inFlight = this.listingInFlight.get(ip);
    if (inFlight) {
      return inFlight;
    }

    const request$ = this.api.listFiles(ip).pipe(
      map(files => {
        if (!files) {
          return this.inventory.files(ip);
        }
        this.inventory.replace(ip, files);
        return files;
      }),
      finalize(() => this.listingInFlight.delete(ip)),
      shareReplay({ bufferSize: 1, refCount: false })
    );

    this.listingInFlight.set(ip, request$);
    return request$;
  }
}

function isGifFilename(name: string): boolean {
  return name.toLowerCase().endsWith('.gif');
}
