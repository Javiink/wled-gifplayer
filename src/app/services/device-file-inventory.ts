export const DEVICE_FILES_STORAGE_PREFIX = 'wled_device_files:';

export interface CachedDeviceFile {
  name: string;
  size: number;
}

interface InventoryState {
  seeded: boolean;
  files: Map<string, number>;
}

interface StoredInventory {
  seeded: boolean;
  files: CachedDeviceFile[];
}

/** In-memory + localStorage map of filenames and sizes on a WLED device, keyed by IP. */
export class DeviceFileInventory {
  private memory = new Map<string, InventoryState>();

  has(ip: string, filename: string): boolean {
    return this.getState(ip).files.has(filename);
  }

  /** True after a successful device listing; sizes are then trusted for eviction. */
  isSeeded(ip: string): boolean {
    return this.getState(ip).seeded;
  }

  files(ip: string): CachedDeviceFile[] {
    const result: CachedDeviceFile[] = [];
    for (const [name, size] of this.getState(ip).files) {
      result.push({ name, size });
    }
    return result;
  }

  add(ip: string, filename: string, size: number): void {
    const state = this.getState(ip);
    state.files.set(filename, size);
    this.persist(ip, state);
  }

  remove(ip: string, filenames: string[]): void {
    if (filenames.length === 0) {
      return;
    }
    const state = this.getState(ip);
    for (const name of filenames) {
      state.files.delete(name);
    }
    this.persist(ip, state);
  }

  /** Replace the inventory with a fresh listing from the device and mark it seeded. */
  replace(ip: string, files: CachedDeviceFile[]): void {
    const state: InventoryState = {
      seeded: true,
      files: new Map(files.map(f => [f.name, f.size]))
    };
    this.memory.set(ip, state);
    this.persist(ip, state);
  }

  private getState(ip: string): InventoryState {
    let state = this.memory.get(ip);
    if (!state) {
      state = this.load(ip);
      this.memory.set(ip, state);
    }
    return state;
  }

  private load(ip: string): InventoryState {
    try {
      const raw = localStorage.getItem(DEVICE_FILES_STORAGE_PREFIX + ip);
      const parsed = raw ? JSON.parse(raw) : null;
      return this.parseStored(parsed);
    } catch {
      return { seeded: false, files: new Map() };
    }
  }

  private parseStored(parsed: unknown): InventoryState {
    if (Array.isArray(parsed)) {
      const files = new Map<string, number>();
      let hasSizes = false;
      for (const entry of parsed) {
        if (typeof entry === 'string') {
          files.set(entry, 0);
        } else if (entry && typeof entry === 'object' && 'name' in entry) {
          const name = String((entry as { name: unknown }).name);
          const size = typeof (entry as { size?: unknown }).size === 'number'
            ? (entry as { size: number }).size
            : 0;
          if (name) {
            files.set(name, size);
            if (size > 0) {
              hasSizes = true;
            }
          }
        }
      }
      return { seeded: hasSizes, files };
    }

    if (parsed && typeof parsed === 'object' && 'files' in parsed) {
      const stored = parsed as StoredInventory;
      const files = new Map<string, number>();
      if (Array.isArray(stored.files)) {
        for (const entry of stored.files) {
          if (!entry || typeof entry.name !== 'string') {
            continue;
          }
          files.set(entry.name, typeof entry.size === 'number' ? entry.size : 0);
        }
      }
      return { seeded: stored.seeded === true, files };
    }

    return { seeded: false, files: new Map() };
  }

  private persist(ip: string, state: InventoryState): void {
    const stored: StoredInventory = {
      seeded: state.seeded,
      files: [...state.files.entries()].map(([name, size]) => ({ name, size }))
    };
    localStorage.setItem(DEVICE_FILES_STORAGE_PREFIX + ip, JSON.stringify(stored));
  }
}
