import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, defer, of } from 'rxjs';
import { finalize } from 'rxjs/operators';

const SHOW_DELAY_MS = 200;
const DEFAULT_MESSAGE_KEY = 'busy.label';

export interface BusyStatus {
  /** i18n key for the overlay label. */
  messageKey: string;
  /** 1-based index of the item currently in progress. */
  current?: number;
  total?: number;
}

const DEFAULT_STATUS: BusyStatus = { messageKey: DEFAULT_MESSAGE_KEY };

/**
 * App-wide busy flag for long-running work that should block interaction.
 * Not tied to WLED — any feature can use {@link run}.
 *
 * The lock (`isBusy`) is immediate; the UI flag (`busy$`) only becomes true
 * after 200ms so short operations do not flash the loader.
 */
@Injectable({ providedIn: 'root' })
export class BusyService {
  private operationInProgress = false;
  private showTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly busySubject = new BehaviorSubject<boolean>(false);
  private readonly statusSubject = new BehaviorSubject<BusyStatus>(DEFAULT_STATUS);
  readonly busy$ = this.busySubject.asObservable();
  readonly status$ = this.statusSubject.asObservable();

  /** True while an operation is running (immediate lock, before the overlay may appear). */
  get isBusy(): boolean {
    return this.operationInProgress;
  }

  /**
   * Marks the app busy for the lifetime of `source`.
   * If already busy at subscribe time, returns an empty observable (no emissions).
   * UI busy is deferred by 200ms; cleared in `finalize`.
   */
  run<T>(source: Observable<T>, messageKey = DEFAULT_MESSAGE_KEY): Observable<T> {
    return defer(() => {
      if (this.operationInProgress) {
        return of() as Observable<T>;
      }
      this.operationInProgress = true;
      this.statusSubject.next({ messageKey });
      this.showTimer = setTimeout(() => {
        this.showTimer = null;
        this.busySubject.next(true);
      }, SHOW_DELAY_MS);

      return source.pipe(
        finalize(() => {
          this.operationInProgress = false;
          if (this.showTimer !== null) {
            clearTimeout(this.showTimer);
            this.showTimer = null;
          }
          this.statusSubject.next(DEFAULT_STATUS);
          this.busySubject.next(false);
        })
      );
    });
  }

  /**
   * Updates the overlay copy while an operation is running.
   * Pass `current` and `total` for countable work (shown as action (n/m)).
   * No-op when nothing is in progress.
   */
  setStatus(messageKey: string, current?: number, total?: number): void {
    if (!this.operationInProgress) {
      return;
    }
    const counted = current !== undefined && total !== undefined && total > 0;
    this.statusSubject.next(
      counted ? { messageKey, current, total } : { messageKey }
    );
  }
}
