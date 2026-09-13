import { Injectable } from '@angular/core';
import { Observable, of } from 'rxjs';
import { catchError, map, switchMap } from 'rxjs/operators';
import { WledApiService } from './wled-api.service';
import { GifFile } from '../models/gif.model';
import { PRESET_PREFIX, PRESET_SLOT_END, PRESET_SLOT_START } from '../models/playlist.model';
import {
  DEFAULT_SEGMENT_SPEED,
  GIF_EFFECT_ID,
  WledPresetEntry,
  WledPresetsFile,
  WledSegment
} from '../models/wled.model';

export type PresetSyncResult =
  | { ok: true; slots: number[] }
  | { ok: false; reason: 'slots' | 'upload' };

/**
 * Maps a playlist onto the WLED preset slots reserved for this app.
 *
 * Presets are written straight into `/presets.json` so that no GIF has to be activated to
 * be stored, and every `gifpl-*` preset from a previous playlist is dropped first.
 */
@Injectable({ providedIn: 'root' })
export class WledPresetsService {
  constructor(private api: WledApiService) { }

  syncGifPresets(ip: string, gifs: GifFile[]): Observable<PresetSyncResult> {
    return this.api.getPresets(ip).pipe(
      switchMap(presets => {
        const cleaned = removeManagedPresets(presets);
        if (countFreeSlots(cleaned) < gifs.length) {
          return of<PresetSyncResult>({ ok: false, reason: 'slots' });
        }

        return this.getSegmentTemplate(ip).pipe(
          switchMap(template => this.writeGifPresets(ip, cleaned, gifs, template))
        );
      })
    );
  }

  private writeGifPresets(
    ip: string,
    presets: WledPresetsFile,
    gifs: GifFile[],
    segmentTemplate: WledSegment | null
  ): Observable<PresetSyncResult> {
    const slots = assignPresetSlots(presets, gifs.length);
    const next: WledPresetsFile = { ...presets };

    gifs.forEach((gif, index) => {
      const slot = slots[index];
      next[String(slot)] = buildGifPreset(gif.file, slot, segmentTemplate);
    });

    return this.api.savePresets(ip, next).pipe(
      map((saved): PresetSyncResult => (saved ? { ok: true, slots } : { ok: false, reason: 'upload' }))
    );
  }

  /** Keeps the current segment geometry so presets render on the same area of the matrix. */
  private getSegmentTemplate(ip: string): Observable<WledSegment | null> {
    return this.api.getState(ip).pipe(
      map(state => state.seg?.[0] ?? null),
      catchError(() => of(null))
    );
  }
}

function removeManagedPresets(presets: WledPresetsFile): WledPresetsFile {
  const result: WledPresetsFile = { ...presets };
  for (const key of Object.keys(result)) {
    const entry = result[key];
    const name = typeof entry?.n === 'string' ? entry.n : '';
    if (name.startsWith(PRESET_PREFIX)) {
      delete result[key];
    }
  }
  return result;
}

function isSlotFree(presets: WledPresetsFile, slot: number): boolean {
  const entry = presets[String(slot)];
  return entry == null || Object.keys(entry).length === 0;
}

function countFreeSlots(presets: WledPresetsFile): number {
  let free = 0;
  for (let slot = PRESET_SLOT_START; slot <= PRESET_SLOT_END; slot++) {
    if (isSlotFree(presets, slot)) {
      free++;
    }
  }
  return free;
}

function assignPresetSlots(presets: WledPresetsFile, count: number): number[] {
  const slots: number[] = [];
  for (let slot = PRESET_SLOT_START; slot <= PRESET_SLOT_END && slots.length < count; slot++) {
    if (isSlotFree(presets, slot)) {
      slots.push(slot);
    }
  }
  return slots;
}

function buildGifPreset(
  filename: string,
  slot: number,
  segmentTemplate: WledSegment | null
): WledPresetEntry {
  const seg: WledSegment = {
    id: 0,
    fx: GIF_EFFECT_ID,
    frz: false,
    sx: DEFAULT_SEGMENT_SPEED,
    ix: 0,
    n: filename
  };

  if (typeof segmentTemplate?.start === 'number') seg.start = segmentTemplate.start;
  if (typeof segmentTemplate?.stop === 'number') seg.stop = segmentTemplate.stop;
  if (typeof segmentTemplate?.len === 'number') seg.len = segmentTemplate.len;

  return {
    n: `${PRESET_PREFIX}${slot}`,
    on: true,
    seg: [seg]
  };
}
