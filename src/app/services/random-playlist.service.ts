import { Injectable } from '@angular/core';
import { GifFile } from '../models/gif.model';
import { MAX_PLAYLIST_GIFS } from '../models/playlist.model';

export const DEFAULT_RANDOM_PLAYLIST_COUNT = 30;

@Injectable({ providedIn: 'root' })
export class RandomPlaylistService {
  /** Pick up to `count` unique GIFs from `pool`, skipping files already in `exclude`. */
  sampleUnique(pool: GifFile[], count: number, exclude: Set<string> = new Set()): GifFile[] {
    if (count <= 0) return [];
    const candidates = pool.filter(g => g?.file && !exclude.has(g.file));
    shuffleInPlace(candidates);
    return candidates.slice(0, count);
  }

  /** Grow or shrink `current` to match `count` (capped by pool size and MAX_PLAYLIST_GIFS). */
  resize(current: GifFile[], pool: GifFile[], count: number): GifFile[] {
    const max = Math.min(Math.max(0, count), pool.length, MAX_PLAYLIST_GIFS);
    if (max <= current.length) {
      return current.slice(0, max);
    }
    const have = new Set(current.map(g => g.file));
    return [...current, ...this.sampleUnique(pool, max - current.length, have)];
  }

  /**
   * Remove `removedFile` and append a different GIF from the pool.
   * If no unused GIF remains, returns `current` unchanged.
   */
  replace(current: GifFile[], pool: GifFile[], removedFile: string): GifFile[] {
    const without = current.filter(g => g.file !== removedFile);
    if (without.length === current.length) {
      return current;
    }
    const have = new Set(without.map(g => g.file));
    const [next] = this.sampleUnique(pool, 1, have);
    return next ? [...without, next] : current;
  }

  /** Empty and sample a fresh list of `count` GIFs from the pool. */
  regenerate(pool: GifFile[], count: number): GifFile[] {
    const max = Math.min(Math.max(0, count), pool.length, MAX_PLAYLIST_GIFS);
    return this.sampleUnique(pool, max);
  }

  /** Default initial count for a new random playlist draft. */
  defaultCount(poolSize: number): number {
    return Math.min(DEFAULT_RANDOM_PLAYLIST_COUNT, poolSize, MAX_PLAYLIST_GIFS);
  }
}

function shuffleInPlace<T>(items: T[]): void {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
}
