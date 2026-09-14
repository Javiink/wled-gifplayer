import { ChangeDetectorRef, inject, OnDestroy, Pipe, PipeTransform } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { Subscription } from 'rxjs';

/** Compact alias for Transloco’s `transloco` pipe. */
@Pipe({
  name: 't',
  standalone: true,
  pure: false
})
export class TPipe implements PipeTransform, OnDestroy {
  private readonly service = inject(TranslocoService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly sub: Subscription;

  constructor() {
    this.sub = this.service.langChanges$.subscribe(() => this.cdr.markForCheck());
  }

  transform(key?: string | null, params?: Record<string, unknown>): string {
    if (key == null || key === '') {
      return '';
    }
    return this.service.translate(key, params);
  }

  ngOnDestroy(): void {
    this.sub.unsubscribe();
  }
}
