import {
  AfterViewInit,
  Component,
  ComponentRef,
  Input,
  OnDestroy,
  Type,
  ViewChild,
  ViewContainerRef,
  inject
} from '@angular/core';
import { Direction, Directionality } from '@angular/cdk/bidi';
import { Subscription } from 'rxjs';

@Component({
  selector: 'app-modal',
  standalone: true,
  host: {
    '[attr.dir]': 'dir',
    class: 'contents'
  },
  template: `
    <div
      class="relative max-w-[100vw] max-h-[100dvh] p-3 sm:p-5 inset-0 flex items-center justify-center z-50"
      [class.h-full]="fullHeightMobile"
      [class.max-sm:items-stretch]="fullHeightMobile">
      <div
        class="relative rounded p-4 sm:p-6 max-w-full max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)]
               flex flex-col min-h-0
               bg-cyan-950 ring ring-cyan-600 shadow-xl shadow-cyan-600/50"
        [class.overflow-y-auto]="!fullHeightMobile"
        [class.overflow-hidden]="fullHeightMobile"
        [class.max-sm:h-full]="fullHeightMobile"
        [class.max-sm:w-full]="fullHeightMobile">
        <button
          type="button"
          class="absolute top-1.5 end-1.5 p-1 aspect-square border border-gray-400 rounded-full leading-0 cursor-pointer z-10"
          (click)="closeModal()"
        ><i class="fas fa-times text-gray-400 leading-0!"></i></button>
        <ng-template #modalContent></ng-template>
      </div>
    </div>
  `
})
export class ModalComponent implements AfterViewInit, OnDestroy {
  @ViewChild('modalContent', { read: ViewContainerRef, static: true }) modalContent!: ViewContainerRef;
  @Input() innerComponent!: Type<any>;
  @Input() innerData?: any;
  @Input() closeFn!: (result?: any) => void;
  /** When true, the shell fills the viewport height on small screens (with margins). */
  @Input() fullHeightMobile = false;

  dir: Direction = 'ltr';

  private innerComponentRef?: ComponentRef<any>;
  private readonly directionality = inject(Directionality);
  private readonly dirSub: Subscription;

  constructor() {
    this.dir = this.directionality.value;
    this.dirSub = this.directionality.change.subscribe(direction => {
      this.dir = direction;
    });
  }

  ngAfterViewInit() {
    this.modalContent.clear();
    this.innerComponentRef = this.modalContent.createComponent(this.innerComponent);
    if (this.innerData) {
      Object.assign(this.innerComponentRef.instance, this.innerData);
    }
    (this.innerComponentRef.instance as any).close = (result?: any) => this.closeModal(result);
  }

  ngOnDestroy(): void {
    this.dirSub.unsubscribe();
  }

  closeModal(result?: any) {
    if (this.closeFn) this.closeFn(result);
  }
}
