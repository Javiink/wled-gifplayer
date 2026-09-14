import { EventEmitter, Injectable, inject } from '@angular/core';
import { Direction, Directionality } from '@angular/cdk/bidi';
import { DOCUMENT } from '@angular/common';

/**
 * CDK's Directionality only reads document.dir once at construction.
 * This subclass stays in sync when the user switches to an RTL/LTR language.
 */
@Injectable()
export class AppDirectionality implements Directionality {
  readonly change = new EventEmitter<Direction>();
  private _value: Direction = 'ltr';

  constructor() {
    const document = inject(DOCUMENT);
    const raw = document.body?.dir || document.documentElement?.dir || 'ltr';
    this._value = raw.toLowerCase() === 'rtl' ? 'rtl' : 'ltr';
  }

  get value(): Direction {
    return this._value;
  }

  set(direction: Direction): void {
    if (this._value === direction) {
      return;
    }
    this._value = direction;
    this.change.emit(direction);
  }

  ngOnDestroy(): void {
    this.change.complete();
  }
}
