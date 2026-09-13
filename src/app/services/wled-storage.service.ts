import { Injectable } from '@angular/core';
import { forkJoin, Observable, of } from 'rxjs';
import { catchError, finalize, map, shareReplay, switchMap, tap } from 'rxjs/operators';
import { DeviceFileInventory } from './device-file-inventory';
import { FavoritesService } from './favorites.service';
import { PlaylistService } from './playlist.service';
import { isMixedContentError, WledApiService } from './wled-api.service';
import { WledNotificationsService } from './wled-notifications.service';
import { DeviceFile, FilesystemInfo } from '../models/wled.model';

/** Extra free space to leave after making room for an upload. */
export const FS_HEADROOM_BYTES = 12 * 1024;

const NO_FILESYSTEM_INFO: FilesystemInfo = { usedKb: 0, totalKb: 0, freeBytes: 0 };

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

  constructor(
    private api: WledApiService,
    private notifications: WledNotificationsService,
    private favoritesService: FavoritesService,
    private playlistService: PlaylistService
  ) { }

  has(ip: string, filename: string): boolean {
    return this.inventory.has(ip, filename);
  }

  add(ip: string, filename: string, size: number): void {
    this.inventory.add(ip, filename, size);
  }

  /** Refresh the cached listing once per successful connection, in the background. */
  syncOnConnect(ip: string): void {
    if (this.syncedIp === ip) {
      return;
    }
    this.syncedIp = ip;
    this.listFiles(ip).subscribe();
  }

  /** Called when the device drops off, so the next connection refreshes the listing again. */
  resetConnectionSync(): void {
    this.syncedIp = null;
  }

  /** One listing to populate cached names + sizes. No-op once the inventory has been seeded. */
  ensureSeeded(ip: string): Observable<void> {
    if (this.inventory.isSeeded(ip)) {
      return of(undefined);
    }
    return this.listFiles(ip).pipe(map(() => undefined));
  }

  getFilesystemInfo(ip: string): Observable<FilesystemInfo> {
    return this.api.getFilesystemInfo(ip).pipe(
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
   * Unprotected GIFs go first; if that is not enough, favorites and playlist GIFs are evicted
   * from the device (they stay in the local favorites/playlists). Names in `protectExtra` — the
   * file being uploaded and the one currently playing — are never deleted.
   */
  ensureSpaceFor(ip: string, bytesNeeded: number, protectExtra: string[]): Observable<SpaceCheck> {
    return this.getFilesystemInfo(ip).pipe(
      switchMap(fs =>
        this.freeSpace(ip, bytesNeeded, protectExtra, this.inventory.files(ip), fs.freeBytes, true)
      )
    );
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

    return forkJoin(
      files.map(file => this.api.deleteFile(ip, file).pipe(catchError(() => of(null))))
    ).pipe(
      tap(() => this.inventory.remove(ip, files)),
      map(() => undefined)
    );
  }

  /** Unprotected GIFs first (largest first), then favorites/playlist GIFs. */
  private pickFilesToDelete(
    deviceFiles: DeviceFile[],
    protectExtra: string[],
    bytesShort: number
  ): string[] {
    const unprotected = this.pickLargestGifs(
      deviceFiles,
      this.getProtectedFilenames(protectExtra),
      bytesShort
    );
    if (unprotected.freed >= bytesShort) {
      return unprotected.names;
    }

    const evicted = this.pickLargestGifs(
      deviceFiles,
      new Set([...protectExtra, ...unprotected.names]),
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
      .filter(file => isGifFilename(file.name) && !skip.has(file.name))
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

  private getProtectedFilenames(extra: string[]): Set<string> {
    const protectedNames = new Set<string>(extra);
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
