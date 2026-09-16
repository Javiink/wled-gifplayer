import { Injectable, Injector, Type, ComponentRef, inject } from '@angular/core';
import { Directionality } from '@angular/cdk/bidi';
import { Overlay } from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import { Subject, firstValueFrom, Subscription } from 'rxjs';
import { ModalComponent } from '../components/modal.component';

export type ModalOpenOptions = {
  /** Make the shell fill the viewport height on small screens. */
  fullHeightMobile?: boolean;
};

@Injectable({ providedIn: 'root' })
export class ModalService {
  private readonly directionality = inject(Directionality);

  constructor(private overlay: Overlay, private injector: Injector) { }

  async open<T, R = any>(
    component: Type<T>,
    data?: Partial<T>,
    options?: ModalOpenOptions
  ): Promise<R | undefined> {
    const overlayRef = this.overlay.create({
      hasBackdrop: true,
      backdropClass: 'bg-black/60',
      panelClass: options?.fullHeightMobile ? ['modal-panel', 'modal-panel--full-mobile'] : 'modal-panel',
      disposeOnNavigation: true,
      direction: this.directionality.value,
      positionStrategy: this.overlay.position().global().centerHorizontally().centerVertically()
    });

    const subject = new Subject<R | undefined>();
    const portal = new ComponentPortal(ModalComponent);
    const containerRef: ComponentRef<ModalComponent> = overlayRef.attach(portal);

    let settled = false;
    const subs: Subscription[] = [];
    const settle = (result?: R) => {
      if (settled) return;
      settled = true;
      subject.next(result);
      subject.complete();
      for (const sub of subs) sub.unsubscribe();
      if (overlayRef.hasAttached()) {
        overlayRef.dispose();
      }
    };

    containerRef.instance.innerComponent = component;
    containerRef.instance.innerData = data;
    containerRef.instance.fullHeightMobile = !!options?.fullHeightMobile;
    containerRef.instance.closeFn = (result?: R) => settle(result);

    // Keep an already-open modal in sync when language (and thus dir) changes inside it.
    subs.push(this.directionality.change.subscribe(direction => {
      overlayRef.setDirection(direction);
    }));

    subs.push(overlayRef.backdropClick().subscribe(() => settle(undefined)));
    // disposeOnNavigation / external dispose must resolve the open() promise
    subs.push(overlayRef.detachments().subscribe(() => settle(undefined)));

    return firstValueFrom(subject);
  }
}
