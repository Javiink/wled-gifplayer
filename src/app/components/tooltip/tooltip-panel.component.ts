import { NgTemplateOutlet } from '@angular/common';
import { Component, Input, TemplateRef } from '@angular/core';

@Component({
  selector: 'app-tooltip-panel',
  standalone: true,
  imports: [NgTemplateOutlet],
  template: `
    <div
      class="pointer-events-auto max-w-xs px-2.5 py-1.5 text-xs leading-snug
             rounded-md bg-slate-900 text-blue-50 border border-cyan-700
             shadow-lg shadow-cyan-900/40 opacity-90"
      role="tooltip"
    >
      @if (isTemplate) {
        <ng-container *ngTemplateOutlet="asTemplate" />
      } @else {
        {{ asText }}
      }
    </div>
  `
})
export class TooltipPanelComponent {
  @Input({ required: true }) content!: string | TemplateRef<unknown>;

  get isTemplate(): boolean {
    return this.content instanceof TemplateRef;
  }

  get asTemplate(): TemplateRef<unknown> {
    return this.content as TemplateRef<unknown>;
  }

  get asText(): string {
    return this.content as string;
  }
}
