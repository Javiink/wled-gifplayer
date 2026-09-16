import { Injectable, inject } from '@angular/core';
import {
  AppBackupV1,
  ParseBackupError,
  parseAppBackupText
} from '../models/app-backup.model';
import { FavoritesService } from './favorites.service';
import { PlaylistService } from './playlist.service';
import { GifProtectionService } from './gif-protection.service';
import { WledService } from './wled.service';
import { LanguagePreferenceService } from '../i18n/language-preference.service';

export type ImportBackupResult =
  | { ok: true }
  | { ok: false; error: ParseBackupError };

/**
 * Collects, downloads, validates and applies portable app backups.
 * Domain services own persistence; this service only orchestrates.
 */
@Injectable({ providedIn: 'root' })
export class AppBackupService {
  private readonly favorites = inject(FavoritesService);
  private readonly playlists = inject(PlaylistService);
  private readonly protection = inject(GifProtectionService);
  private readonly wled = inject(WledService);
  private readonly languagePrefs = inject(LanguagePreferenceService);

  collect(): AppBackupV1 {
    return {
      v: 1,
      favorites: this.favorites.getFavorites(),
      playlists: this.playlists.getPlaylists(),
      wledIp: this.wled.getWledIp(),
      languagePreference: this.languagePrefs.getPreference(),
      protectedGifs: [...this.protection.getProtected()]
    };
  }

  /** Build snapshot and trigger a browser download. */
  exportToFile(): void {
    const backup = this.collect();
    const json = JSON.stringify(backup, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `wled-gifplayer-backup-${this.todayStamp()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  /**
   * Parse and validate file text, then replace all user domains.
   * On failure, no localStorage writes occur.
   */
  async importFromText(text: string): Promise<ImportBackupResult> {
    const parsed = parseAppBackupText(text);
    if (!parsed.ok) {
      return { ok: false, error: parsed.error };
    }
    this.apply(parsed.data);
    return { ok: true };
  }

  async importFromFile(file: File): Promise<ImportBackupResult> {
    const text = await file.text();
    return this.importFromText(text);
  }

  private apply(data: AppBackupV1): void {
    this.favorites.replaceAll(data.favorites);
    this.playlists.replaceAll(data.playlists);
    this.protection.replaceAll(data.protectedGifs);
    this.languagePrefs.setPreference(data.languagePreference);

    const ip = data.wledIp?.trim() || null;
    if (ip) {
      this.wled.setWledIp(ip);
    } else {
      this.wled.clearWledIp();
    }
    this.wled.refreshDeviceState();
  }

  private todayStamp(): string {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }
}
