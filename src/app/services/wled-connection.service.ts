import { Injectable } from '@angular/core';

const STORAGE_KEY = 'wled_ip';

/** Holds the IP of the device this app talks to, persisted across sessions. */
@Injectable({ providedIn: 'root' })
export class WledConnectionService {
  private currentIp: string | null = localStorage.getItem(STORAGE_KEY);

  get ip(): string | null {
    return this.currentIp;
  }

  setIp(ip: string): void {
    this.currentIp = ip;
    localStorage.setItem(STORAGE_KEY, ip);
  }

  clearIp(): void {
    this.currentIp = null;
    localStorage.removeItem(STORAGE_KEY);
  }
}
