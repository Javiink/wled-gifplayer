import { Injectable } from '@angular/core';
import { from, Observable, of, timer } from 'rxjs';
import { catchError, concatMap, delay, map, switchMap, toArray } from 'rxjs/operators';
import { BusyService } from './busy.service';
import { GifService } from './gif.service';
import { WledApiService } from './wled-api.service';
import { FS_HEADROOM_BYTES, WledStorageService } from './wled-storage.service';
import { GifFile } from '../models/gif.model';

/** Pause after an upload so the device finishes writing before the next one starts. */
const UPLOAD_SETTLE_MS = 300;
const UPLOAD_RETRY_DELAY_MS = 500;
const UPLOAD_MAX_RETRIES = 2;

export interface SizedGif {
  gif: GifFile;
  size: number;
}

export type GifDeliveryResult =
  | { ok: true }
  | { ok: false; reason: 'space' | 'upload' };

const DELIVERED: GifDeliveryResult = { ok: true };

/** Gets GIFs from the GIF server onto the device, making room for them first. */
@Injectable({ providedIn: 'root' })
export class WledGifTransferService {
  constructor(
    private api: WledApiService,
    private storage: WledStorageService,
    private gifService: GifService,
    private busy: BusyService
  ) { }

  /**
   * Make sure a GIF is on the device: skip the upload when it is already known to be there,
   * otherwise free space and upload it. `protectExtra` names are never evicted to make room.
   */
  ensureOnDevice(
    ip: string,
    filename: string,
    protectExtra: string[] = []
  ): Observable<GifDeliveryResult> {
    if (this.storage.has(ip, filename)) {
      return of(DELIVERED);
    }

    return this.api.fileExists(ip, filename).pipe(
      switchMap(exists => {
        if (exists === 'yes') {
          this.storage.add(ip, filename, 0);
          return of(DELIVERED);
        }
        return this.storage.ensureSeeded(ip).pipe(
          switchMap(() => this.freeSpaceAndUpload(ip, filename, protectExtra))
        );
      })
    );
  }

  /** Uploads GIFs one by one and returns those the device confirmed. */
  uploadAll(ip: string, gifs: GifFile[]): Observable<GifFile[]> {
    if (gifs.length === 0) {
      return of([]);
    }

    return from(gifs).pipe(
      concatMap((gif, index) => {
        this.busy.setStatus('busy.uploading', index + 1, gifs.length);
        return this.upload(ip, gif.file).pipe(
          switchMap(uploaded => (uploaded ? of(gif).pipe(delay(UPLOAD_SETTLE_MS)) : of(null)))
        );
      }),
      toArray(),
      map(results => results.filter((gif): gif is GifFile => gif !== null))
    );
  }

  /** Downloads each GIF from the GIF server to learn its size (0 when unavailable). */
  measure(gifs: GifFile[]): Observable<SizedGif[]> {
    return from(gifs).pipe(
      concatMap((gif, index) => {
        this.busy.setStatus('busy.preparing', index + 1, gifs.length);
        return this.measureOne(gif.file).pipe(map(size => ({ gif, size })));
      }),
      toArray()
    );
  }

  /** Takes GIFs in order while they fit in the free space, leaving the headroom untouched. */
  selectFitting(sized: SizedGif[], freeBytes: number): { fitting: GifFile[]; skipped: GifFile[] } {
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

  private freeSpaceAndUpload(
    ip: string,
    filename: string,
    protectExtra: string[]
  ): Observable<GifDeliveryResult> {
    // Seeding the inventory may have revealed the file is already there.
    if (this.storage.has(ip, filename)) {
      return of(DELIVERED);
    }

    return this.measureOne(filename).pipe(
      switchMap(size => {
        if (size <= 0) {
          return of<GifDeliveryResult>({ ok: false, reason: 'upload' });
        }

        return this.storage.ensureSpaceFor(ip, size, [filename, ...protectExtra]).pipe(
          switchMap(space => {
            if (!space.ok) {
              return of<GifDeliveryResult>({ ok: false, reason: 'space' });
            }
            this.busy.setStatus('busy.uploading', 1, 1);
            return this.upload(ip, filename).pipe(
              map((uploaded): GifDeliveryResult =>
                uploaded ? DELIVERED : { ok: false, reason: 'upload' }
              )
            );
          })
        );
      })
    );
  }

  private measureOne(filename: string): Observable<number> {
    return from(
      this.gifService.fetchGifBlob(filename)
        .then(blob => blob.size)
        .catch(() => 0)
    );
  }

  private upload(ip: string, filename: string, attempt = 0): Observable<boolean> {
    return from(this.gifService.fetchGifBlob(filename)).pipe(
      switchMap(blob =>
        this.api.uploadFile(ip, `/${filename}`, blob).pipe(
          switchMap(result => {
            if (result.ok) {
              this.storage.add(ip, filename, blob.size);
              return of(true);
            }
            if (attempt < UPLOAD_MAX_RETRIES) {
              return this.retryUpload(ip, filename, attempt);
            }
            console.warn(`Upload failed for ${filename}:`, result.status, result.text);
            return of(false);
          })
        )
      ),
      catchError(error => {
        console.warn(`Upload error for ${filename}:`, error);
        return attempt < UPLOAD_MAX_RETRIES ? this.retryUpload(ip, filename, attempt) : of(false);
      })
    );
  }

  private retryUpload(ip: string, filename: string, attempt: number): Observable<boolean> {
    return timer(UPLOAD_RETRY_DELAY_MS).pipe(
      switchMap(() => this.upload(ip, filename, attempt + 1))
    );
  }
}
