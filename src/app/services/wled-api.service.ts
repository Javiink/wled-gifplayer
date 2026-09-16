import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { from, Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { DeviceFileExists, interpretExistsResponse } from './device-file-exists';
import {
  DeviceFile,
  DeviceInfo,
  FilesystemInfo,
  WledPresetsFile,
  WledState
} from '../models/wled.model';

export const PRESETS_PATH = '/presets.json';

/** Device files that are never listed as GIFs nor deleted to free space. */
const SYSTEM_FILES = new Set([
  'presets.json',
  'cfg.json',
  'wsec.json',
  'presets.bak',
  'cfg.bak',
  'gifplayer.htm'
]);

export interface UploadResult {
  ok: boolean;
  status: number;
  text: string;
}

/**
 * The browser reports requests blocked by the mixed-content policy (and unreachable
 * hosts) as an opaque status 0 error.
 */
export function isMixedContentError(error: unknown): boolean {
  return error instanceof HttpErrorResponse
    && error.status === 0
    && error.statusText === 'Unknown Error';
}

/** Turns any request into a success flag: true when it completed, false on any error. */
export function requestSucceeded<T>(source: Observable<T>): Observable<boolean> {
  return source.pipe(
    map(() => true),
    catchError(() => of(false))
  );
}

/**
 * Transport layer for a single WLED device: one method per HTTP endpoint, no UI and no
 * caching. Reads propagate their errors so callers can tell "unreachable" from "empty".
 */
@Injectable({ providedIn: 'root' })
export class WledApiService {
  constructor(private http: HttpClient) { }

  getState(ip: string): Observable<WledState> {
    return this.http.get<WledState>(`http://${ip}/json/state`);
  }

  setState(ip: string, payload: Record<string, unknown>): Observable<void> {
    return this.http.post<void>(`http://${ip}/json/state`, payload);
  }

  getInfo(ip: string): Observable<DeviceInfo> {
    return this.http.get<{
      name?: string;
      ver?: string;
      fs?: { u?: number; t?: number };
    }>(`http://${ip}/json/info`).pipe(
      map(info => {
        const usedKb = info.fs?.u ?? 0;
        const totalKb = info.fs?.t ?? 0;
        return {
          name: info.name?.trim() || 'WLED',
          version: typeof info.ver === 'string' ? info.ver : '',
          fs: {
            usedKb,
            totalKb,
            freeBytes: Math.max(0, (totalKb - usedKb) * 1024)
          }
        };
      })
    );
  }

  getFilesystemInfo(ip: string): Observable<FilesystemInfo> {
    return this.getInfo(ip).pipe(map(info => info.fs));
  }

  /** Lists user files on the device. Resolves to null when the device cannot be listed. */
  listFiles(ip: string): Observable<DeviceFile[] | null> {
    return this.http.get<unknown>(`http://${ip}/edit`, { params: { list: '/' } }).pipe(
      map(data => parseFileList(data)),
      catchError(() => this.listFilesAsText(ip)),
      catchError(() => of(null))
    );
  }

  /** Older firmwares answer the listing with a text content type that Angular cannot parse. */
  private listFilesAsText(ip: string): Observable<DeviceFile[] | null> {
    return this.http.get(`http://${ip}/edit?list=/`, { responseType: 'text' }).pipe(
      map(text => {
        try {
          return parseFileList(JSON.parse(text));
        } catch {
          return null;
        }
      })
    );
  }

  deleteFile(ip: string, filename: string): Observable<unknown> {
    return this.http.request('GET', `http://${ip}/edit`, {
      params: { func: 'delete', path: encodeURI(`/${filename}`) },
      responseType: 'text'
    });
  }

  /** Cheap existence check: the new WLED editor answers 404 vs 400. Never downloads the file. */
  fileExists(ip: string, filename: string): Observable<DeviceFileExists> {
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

  /** Uploads a file to the device filesystem. Rejects only on network errors. */
  uploadFile(ip: string, path: string, blob: Blob): Observable<UploadResult> {
    const formData = new FormData();
    formData.append('data', blob, path);

    return from(fetch(`http://${ip}/upload`, { method: 'POST', body: formData })).pipe(
      switchMap(response =>
        from(response.text()).pipe(
          map(text => ({
            ok: response.ok && /UPLOADED/i.test(text),
            status: response.status,
            text
          }))
        )
      )
    );
  }

  getPresets(ip: string): Observable<WledPresetsFile> {
    return this.http.get<WledPresetsFile>(`http://${ip}${PRESETS_PATH}`).pipe(
      map(data => (data && typeof data === 'object' ? { ...data } : emptyPresets())),
      catchError(() => of(emptyPresets()))
    );
  }

  savePresets(ip: string, presets: WledPresetsFile): Observable<boolean> {
    const blob = new Blob([JSON.stringify(presets)], { type: 'application/json' });

    return this.uploadFile(ip, PRESETS_PATH, blob).pipe(
      map(result => {
        if (!result.ok) {
          console.warn('presets.json upload failed:', result.status, result.text);
        }
        return result.ok;
      }),
      catchError(err => {
        console.warn('presets.json upload error:', err);
        return of(false);
      })
    );
  }
}

function emptyPresets(): WledPresetsFile {
  return { '0': {} };
}

/** Returns null when the payload is not a listing, so callers keep their cached view. */
function parseFileList(data: unknown): DeviceFile[] | null {
  if (!Array.isArray(data)) {
    return null;
  }

  const files: DeviceFile[] = [];
  for (const entry of data) {
    if (!entry || typeof entry !== 'object' || !('name' in entry)) continue;

    const raw = entry as { name: string; size?: number; type?: string };
    if (raw.type && raw.type !== 'file') continue;

    const name = String(raw.name).replace(/^\//, '');
    if (!name || SYSTEM_FILES.has(name.toLowerCase())) continue;

    files.push({ name, size: typeof raw.size === 'number' ? raw.size : 0 });
  }
  return files;
}
