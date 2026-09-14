import { Injectable } from '@angular/core';
import { BehaviorSubject, Observable, defer, of } from 'rxjs';
import { finalize } from 'rxjs/operators';

const SHOW_DELAY_MS = 200;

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
  readonly busy$ = this.busySubject.asObservable();

  /** True while an operation is running (immediate lock, before the overlay may appear). */
  get isBusy(): boolean {
    return this.operationInProgress;
  }

  /**
   * Marks the app busy for the lifetime of `source`.
   * If already busy at subscribe time, returns an empty observable (no emissions).
   * UI busy is deferred by 200ms; cleared in `finalize`.
   */
  run<T>(source: Observable<T>): Observable<T> {
    return defer(() => {
      if (this.operationInProgress) {
        return of() as Observable<T>;
      }
      this.operationInProgress = true;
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
          this.busySubject.next(false);
        })
      );
    });
  }
}
