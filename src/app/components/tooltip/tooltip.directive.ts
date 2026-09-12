import {
  ConnectedPosition,
  Overlay,
  OverlayPositionBuilder,
  OverlayRef
} from '@angular/cdk/overlay';
import { ComponentPortal } from '@angular/cdk/portal';
import {
  Directive,
  ElementRef,
  HostListener,
  Input,
  OnChanges,
  OnDestroy,
  SimpleChanges,
  TemplateRef
} from '@angular/core';
import { Subscription } from 'rxjs';
import { TooltipPanelComponent } from './tooltip-panel.component';

export type TooltipTrigger = 'hover' | 'click';
export type TooltipPlacement = 'top' | 'bottom' | 'left' | 'right';

@Directive({
  selector: '[appTooltip]',
  standalone: true
})
export class TooltipDirective implements OnChanges, OnDestroy {
  /** Plain text or an `ng-template` ref for HTML content. */
  @Input('appTooltip') content: string | TemplateRef<unknown> | null = null;

  /** `hover` (default) or `click` — click stays open until outside click / Escape. */
  @Input() tooltipTrigger: TooltipTrigger = 'hover';

  /** Preferred placement; CDK falls back if it does not fit. */
  @Input() tooltipPlacement: TooltipPlacement = 'bottom';

  @Input() tooltipDisabled = false;

  private overlayRef: OverlayRef | null = null;
  private backdropSub?: Subscription;
  private open = false;

  constructor(
    private host: ElementRef<HTMLElement>,
    private overlay: Overlay,
    private positionBuilder: OverlayPositionBuilder
  ) {}

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['tooltipDisabled'] && this.tooltipDisabled) {
      this.hide();
    }
    if (this.open && (changes['content'] || changes['tooltipPlacement'])) {
      this.hide();
      this.show();
    }
  }

  ngOnDestroy(): void {
    this.hide();
  }

  @HostListener('mouseenter')
  onMouseEnter(): void {
    if (this.tooltipTrigger === 'hover') {
      this.show();
    }
  }

  @HostListener('mouseleave')
  onMouseLeave(): void {
    if (this.tooltipTrigger === 'hover') {
      this.hide();
    }
  }

  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    if (this.tooltipTrigger !== 'click' || this.tooltipDisabled) {
      return;
    }
    event.stopPropagation();
    if (this.open) {
      this.hide();
    } else {
      this.show();
    }
  }

  @HostListener('keydown.escape')
  onEscape(): void {
    this.hide();
  }

  private show(): void {
    if (this.tooltipDisabled || this.open || this.isEmpty()) {
      return;
    }

    const positionStrategy = this.positionBuilder
      .flexibleConnectedTo(this.host)
      .withFlexibleDimensions(false)
      .withPush(true)
      .withViewportMargin(8)
      .withPositions(this.positionsFor(this.tooltipPlacement));

    const isClick = this.tooltipTrigger === 'click';

    this.overlayRef = this.overlay.create({
      positionStrategy,
      scrollStrategy: this.overlay.scrollStrategies.reposition(),
      hasBackdrop: isClick,
      backdropClass: isClick ? 'cdk-overlay-transparent-backdrop' : undefined,
      panelClass: 'app-tooltip-panel'
    });

    const portal = new ComponentPortal(TooltipPanelComponent);
    const ref = this.overlayRef.attach(portal);
    ref.instance.content = this.content!;

    if (isClick) {
      this.backdropSub = this.overlayRef.backdropClick().subscribe(() => this.hide());
    }

    this.open = true;
    this.host.nativeElement.setAttribute('aria-expanded', 'true');
  }

  private hide(): void {
    this.backdropSub?.unsubscribe();
    this.backdropSub = undefined;
    this.overlayRef?.dispose();
    this.overlayRef = null;
    this.open = false;
    this.host.nativeElement.removeAttribute('aria-expanded');
  }

  private isEmpty(): boolean {
    if (this.content == null) {
      return true;
    }
    if (typeof this.content === 'string') {
      return this.content.trim().length === 0;
    }
    return false;
  }

  private positionsFor(placement: TooltipPlacement): ConnectedPosition[] {
    const gap = 8;
    const map: Record<TooltipPlacement, ConnectedPosition> = {
      top: {
        originX: 'center',
        originY: 'top',
        overlayX: 'center',
        overlayY: 'bottom',
        offsetY: -gap
      },
      bottom: {
        originX: 'center',
        originY: 'bottom',
        overlayX: 'center',
        overlayY: 'top',
        offsetY: gap
      },
      left: {
        originX: 'start',
        originY: 'center',
        overlayX: 'end',
        overlayY: 'center',
        offsetX: -gap
      },
      right: {
        originX: 'end',
        originY: 'center',
        overlayX: 'start',
        overlayY: 'center',
        offsetX: gap
      }
    };

    const preferred = map[placement];
    const fallbacks = (['top', 'bottom', 'right', 'left'] as TooltipPlacement[])
      .filter(p => p !== placement)
      .map(p => map[p]);

    return [preferred, ...fallbacks];
  }
}
