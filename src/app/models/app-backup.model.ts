import { GifFile } from './gif.model';
import { Playlist } from './playlist.model';
import { isLangId, LanguagePreference } from '../i18n/available-langs';

/** Portable app backup file (v1). Domain data only — not localStorage key names. */
export interface AppBackupV1 {
  v: 1;
  favorites: GifFile[];
  playlists: Playlist[];
  wledIp: string | null;
  languagePreference: LanguagePreference;
  protectedGifs: string[];
}

export type ParseBackupError = 'not_json' | 'invalid_shape' | 'unsupported_version';

export type ParseBackupResult =
  | { ok: true; data: AppBackupV1 }
  | { ok: false; error: ParseBackupError };

function isGifFile(value: unknown): value is GifFile {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const g = value as Record<string, unknown>;
  return typeof g['file'] === 'string' && g['file'].length > 0 && typeof g['date'] === 'number';
}

function isPlaylist(value: unknown): value is Playlist {
  if (!value || typeof value !== 'object') {
    return false;
  }
  const p = value as Record<string, unknown>;
  return (
    typeof p['id'] === 'string' &&
    p['id'].length > 0 &&
    typeof p['name'] === 'string' &&
    typeof p['randomize'] === 'boolean' &&
    typeof p['durationSeconds'] === 'number' &&
    Array.isArray(p['gifs']) &&
    p['gifs'].every(isGifFile)
  );
}

function isLanguagePreference(value: unknown): value is LanguagePreference {
  return value === 'auto' || (typeof value === 'string' && isLangId(value));
}

/**
 * Validate a parsed JSON value as AppBackupV1.
 * Extra fields are ignored. Unknown `v` rejects the whole payload.
 */
export function parseAppBackup(raw: unknown): ParseBackupResult {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'invalid_shape' };
  }

  const obj = raw as Record<string, unknown>;

  if (!('v' in obj)) {
    return { ok: false, error: 'invalid_shape' };
  }
  if (obj['v'] !== 1) {
    return { ok: false, error: 'unsupported_version' };
  }

  if (!Array.isArray(obj['favorites']) || !obj['favorites'].every(isGifFile)) {
    return { ok: false, error: 'invalid_shape' };
  }
  if (!Array.isArray(obj['playlists']) || !obj['playlists'].every(isPlaylist)) {
    return { ok: false, error: 'invalid_shape' };
  }

  const wledIp = obj['wledIp'];
  if (wledIp !== null && typeof wledIp !== 'string') {
    return { ok: false, error: 'invalid_shape' };
  }

  if (!isLanguagePreference(obj['languagePreference'])) {
    return { ok: false, error: 'invalid_shape' };
  }

  if (
    !Array.isArray(obj['protectedGifs']) ||
    !obj['protectedGifs'].every((n): n is string => typeof n === 'string' && n.length > 0)
  ) {
    return { ok: false, error: 'invalid_shape' };
  }

  return {
    ok: true,
    data: {
      v: 1,
      favorites: obj['favorites'] as GifFile[],
      playlists: obj['playlists'] as Playlist[],
      wledIp: wledIp as string | null,
      languagePreference: obj['languagePreference'] as LanguagePreference,
      protectedGifs: obj['protectedGifs'] as string[]
    }
  };
}

/** Parse a backup from a UTF-8 text file body. */
export function parseAppBackupText(text: string): ParseBackupResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return { ok: false, error: 'not_json' };
  }
  return parseAppBackup(raw);
}
