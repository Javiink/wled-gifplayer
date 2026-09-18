import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { isMixedContentError, requestSucceeded, WledApiService } from './wled-api.service';
import { WledConnectionService } from './wled-connection.service';
import { WledNotificationsService } from './wled-notifications.service';
import { WledStorageService } from './wled-storage.service';
import {
  DEFAULT_PLAYBACK_STATE,
  DevicePlaybackState,
  GIF_EFFECT_ID,
  WledState
} from '../models/wled.model';

/** Mirrors the device playback state locally and applies the changes made from the UI. */
@Injectable({ providedIn: 'root' })
export class WledDeviceStateService {
  private readonly currentGifSubject = new BehaviorSubject<string | null>(null);
  readonly currentGif$ = this.currentGifSubject.asObservable();

  private readonly stateSubject = new BehaviorSubject<DevicePlaybackState>({ ...DEFAULT_PLAYBACK_STATE });
  readonly deviceState$ = this.stateSubject.asObservable();

  constructor(
    private api: WledApiService,
    private connection: WledConnectionService,
    private storage: WledStorageService,
    private notifications: WledNotificationsService
  ) { }

  get currentGif(): string | null {
    return this.currentGifSubject.getValue();
  }

  setCurrentGif(filename: string | null): void {
    this.currentGifSubject.next(filename);
  }

  /** Reads the device state and publishes it. Marks the device unreachable when it fails. */
  refresh(): Observable<boolean> {
    const ip = this.connection.ip;
    if (!ip) {
      this.markUnreachable();
      return of(false);
    }

    return this.api.getState(ip).pipe(
      catchError(error => {
        if (isMixedContentError(error)) {
          console.error(error);
          this.notifications.mixedContentBlocked();
        }
        this.markUnreachable();
        return of(null);
      }),
      switchMap(state => {
        if (!state) {
          return of(false);
        }
        this.apply(state);
        return this.storage.syncOnConnect(ip).pipe(map(() => true));
      })
    );
  }

  setPower(on: boolean): Observable<boolean> {
    return this.send({ on });
  }

  setBrightness(bri: number): Observable<boolean> {
    // WLED accepts bri 0 as off, but state responses never return 0 (they report the last
    // on-brightness). Keeping 1–255 stops the slider from jumping after a refresh.
    return this.send({ bri: clampBrightness(bri) });
  }

  setSpeed(sx: number): Observable<boolean> {
    return this.send({ seg: { id: 0, sx: clampByte(sx) } });
  }

  setFreeze(frz: boolean): Observable<boolean> {
    return this.send({ seg: { id: 0, frz } });
  }

  private send(payload: Record<string, unknown>): Observable<boolean> {
    const ip = this.connection.ip;
    if (!ip) {
      return of(false);
    }

    return this.api.setState(ip, payload).pipe(
      requestSucceeded,
      switchMap(ok => (ok ? this.refresh().pipe(map(() => true)) : of(false)))
    );
  }

  private apply(state: WledState): void {
    const seg = state.seg?.[0] ?? null;
    this.currentGifSubject.next(seg?.n && seg.fx === GIF_EFFECT_ID ? String(seg.n) : null);

    const previous = this.stateSubject.getValue();
    this.stateSubject.next({
      on: typeof state.on === 'boolean' ? state.on : previous.on,
      bri: typeof state.bri === 'number' ? clampBrightness(state.bri) : previous.bri,
      sx: typeof seg?.sx === 'number' ? clampByte(seg.sx) : previous.sx,
      frz: typeof seg?.frz === 'boolean' ? seg.frz : previous.frz,
      reachable: true
    });
  }

  private markUnreachable(): void {
    this.stateSubject.next({ ...this.stateSubject.getValue(), reachable: false });
    this.storage.resetConnectionSync();
  }
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function clampBrightness(value: number): number {
  return Math.max(1, Math.min(255, Math.round(value)));
}
