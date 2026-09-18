import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  ViewChild
} from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { TooltipDirective } from './tooltip/tooltip.directive';

@Component({
  selector: 'app-section-actions-menu',
  standalone: true,
  imports: [TPipe, TooltipDirective],
  template: `
    <div class="relative" #menuRoot>
      <button
        type="button"
        (click)="toggle($event)"
        [disabled]="disabled"
        [appTooltip]="'gif.more' | t"
        [tooltipDisabled]="open"
        [attr.aria-label]="'gif.more' | t"
        [attr.aria-expanded]="open"
        aria-haspopup="menu"
        class="shrink-0 inline-flex items-center justify-center rounded p-1.5
               cursor-pointer transition-colors text-cyan-400 hover:text-cyan-200
               disabled:opacity-50 disabled:cursor-not-allowed
               focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
        <i class="fas fa-ellipsis" aria-hidden="true"></i>
      </button>
      @if (open) {
        <div
          #menuRef
          role="menu"
          class="absolute left-0 top-full mt-1 z-[300] min-w-40 max-w-52 bg-cyan-950 border border-cyan-700 rounded-lg shadow-lg py-1 text-sm text-left pointer-events-auto"
          [style.transform]="shiftRight ? 'translateX(50%)' : null">
          <button
            type="button"
            role="menuitem"
            (click)="emitPlayRandom($event)"
            class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer">
            <i class="fas fa-dice-five fa-fw" aria-hidden="true"></i>
            {{ 'playlist.playRandom' | t }}
          </button>
          <button
            type="button"
            role="menuitem"
            (click)="emitRandomPlaylist($event)"
            class="flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-cyan-900 cursor-pointer">
            <i class="fas fa-wand-magic-sparkles fa-fw" aria-hidden="true"></i>
            {{ 'playlist.randomButton' | t }}
          </button>
        </div>
      }
    </div>
  `
})
export class SectionActionsMenuComponent {
  @Input() disabled = false;
  @Output() playRandom = new EventEmitter<void>();
  @Output() randomPlaylist = new EventEmitter<void>();

  @ViewChild('menuRoot') menuRoot?: ElementRef<HTMLElement>;
  @ViewChild('menuRef') menuRef?: ElementRef<HTMLElement>;

  open = false;
  shiftRight = false;

  @HostListener('window:resize')
  onWindowResize(): void {
    if (this.open) {
      this.updatePlacement();
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.open) {
      return;
    }
    const root = this.menuRoot?.nativeElement;
    if (root && !root.contains(event.target as Node)) {
      this.close();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.close();
  }

  toggle(event: Event): void {
    event.stopPropagation();
    if (this.disabled) {
      return;
    }
    this.open = !this.open;
    if (this.open) {
      setTimeout(() => this.updatePlacement(), 0);
    } else {
      this.shiftRight = false;
    }
  }

  emitPlayRandom(event: Event): void {
    event.stopPropagation();
    this.close();
    this.playRandom.emit();
  }

  emitRandomPlaylist(event: Event): void {
    event.stopPropagation();
    this.close();
    this.randomPlaylist.emit();
  }

  private close(): void {
    this.open = false;
    this.shiftRight = false;
  }

  private updatePlacement(): void {
    const menuEl = this.menuRef?.nativeElement;
    if (!menuEl) {
      this.shiftRight = false;
      return;
    }
    const rect = menuEl.getBoundingClientRect();
    this.shiftRight = rect.left < 0;
  }
}
