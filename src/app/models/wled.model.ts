/** WLED effect that renders a GIF stored on the device filesystem. */
export const GIF_EFFECT_ID = 53;

/** Effect shown on the matrix while GIFs are being uploaded. */
export const UPLOAD_PLACEHOLDER_EFFECT_ID = 183;

/** Segment speed used when this app starts a GIF. */
export const DEFAULT_SEGMENT_SPEED = 128;

/** Playback state of the device as shown by the UI controls. */
export interface DevicePlaybackState {
  on: boolean;
  bri: number;
  sx: number;
  frz: boolean;
  reachable: boolean;
}

export const DEFAULT_PLAYBACK_STATE: DevicePlaybackState = {
  on: false,
  bri: 128,
  sx: 128,
  frz: false,
  reachable: false
};

/** A file on the device filesystem. */
export interface DeviceFile {
  name: string;
  size: number;
}

export interface FilesystemInfo {
  usedKb: number;
  totalKb: number;
  freeBytes: number;
}

/** Identity and filesystem snapshot from `GET /json/info`. */
export interface DeviceInfo {
  name: string;
  version: string;
  fs: FilesystemInfo;
}

/** Connection + identity + storage as shown in the hero legend. */
export interface DeviceStatusView {
  hasIp: boolean;
  reachable: boolean;
  name: string | null;
  version: string | null;
  fs: FilesystemInfo | null;
}

/** Segment as returned by / sent to `/json/state`. Only the fields this app uses are typed. */
export interface WledSegment {
  id?: number;
  n?: string;
  fx?: number;
  sx?: number;
  ix?: number;
  frz?: boolean;
  start?: number;
  stop?: number;
  len?: number;
  [key: string]: unknown;
}

export interface WledState {
  on?: boolean;
  bri?: number;
  seg?: WledSegment[];
  [key: string]: unknown;
}

export interface WledPresetEntry {
  n?: string;
  on?: boolean;
  seg?: WledSegment[];
  [key: string]: unknown;
}

/** Contents of `/presets.json`, keyed by slot number. */
export type WledPresetsFile = Record<string, WledPresetEntry>;
