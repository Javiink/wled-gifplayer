import { Injectable, NgZone, OnDestroy } from '@angular/core';

export type ViewportPresenceCallback = (isNearViewport: boolean) => void;

/**
 * Shared IntersectionObserver for near-viewport detection.
 * One observer for all GIF tiles avoids per-item observer overhead.
 */
@Injectable({ providedIn: 'root' })
export class ViewportPresenceService implements OnDestroy {
  private readonly callbacks = new Map<Element, ViewportPresenceCallback>();
  private observer: IntersectionObserver | null = null;

  constructor(private zone: NgZone) {}

  observe(element: Element, callback: ViewportPresenceCallback): void {
    this.ensureObserver();
    this.callbacks.set(element, callback);
    this.observer!.observe(element);
  }

  unobserve(element: Element): void {
    this.callbacks.delete(element);
    this.observer?.unobserve(element);
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
    this.observer = null;
    this.callbacks.clear();
  }

  private ensureObserver(): void {
    if (this.observer) return;

    // Run outside Angular; callbacks re-enter the zone only when presence changes.
    this.zone.runOutsideAngular(() => {
      this.observer = new IntersectionObserver(
        entries => {
          for (const entry of entries) {
            const cb = this.callbacks.get(entry.target);
            if (!cb) continue;
            const near = entry.isIntersecting;
            this.zone.run(() => cb(near));
          }
        },
        {
          root: null,
          // ~2–3 rows of 96px tiles + gap
          rootMargin: '400px 0px',
          threshold: 0
        }
      );
    });
  }
}
