import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';

/**
 * Hard-protect set for GIFs on the device filesystem.
 * Locked filenames are never auto-evicted when reclaiming space.
 * Persisted in this browser only, globally by filename (not per device IP).
 */
@Injectable({ providedIn: 'root' })
export class GifProtectionService {
  private readonly storageKey = 'wled_protected_gifs';
  private readonly protectedSubject = new BehaviorSubject<ReadonlySet<string>>(this.load());
  readonly protected$ = this.protectedSubject.asObservable();

  isProtected(filename: string): boolean {
    return this.protectedSubject.getValue().has(filename);
  }

  getProtected(): ReadonlySet<string> {
    return this.protectedSubject.getValue();
  }

  toggle(filename: string): void {
    if (!filename) {
      return;
    }
    const next = new Set(this.protectedSubject.getValue());
    if (next.has(filename)) {
      next.delete(filename);
    } else {
      next.add(filename);
    }
    this.save(next);
  }

  protect(filename: string): void {
    if (!filename || this.isProtected(filename)) {
      return;
    }
    const next = new Set(this.protectedSubject.getValue());
    next.add(filename);
    this.save(next);
  }

  unprotect(filename: string): void {
    if (!filename || !this.isProtected(filename)) {
      return;
    }
    const next = new Set(this.protectedSubject.getValue());
    next.delete(filename);
    this.save(next);
  }

  /** Replace the entire hard-protect set (import/backup). Dedupes filenames. */
  replaceAll(names: string[]): void {
    const next = new Set(names.filter((name): name is string => typeof name === 'string' && !!name));
    this.save(next);
  }

  private load(): ReadonlySet<string> {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (!raw) {
        return new Set();
      }
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return new Set();
      }
      return new Set(parsed.filter((name): name is string => typeof name === 'string' && !!name));
    } catch {
      return new Set();
    }
  }

  private save(names: Set<string>): void {
    localStorage.setItem(this.storageKey, JSON.stringify([...names]));
    this.protectedSubject.next(names);
  }
}
