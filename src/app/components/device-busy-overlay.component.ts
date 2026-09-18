import { AsyncPipe } from '@angular/common';
import { Component } from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { BusyService } from '../services/busy.service';

@Component({
  selector: 'app-device-busy-overlay',
  standalone: true,
  imports: [AsyncPipe, TPipe],
  template: `
    @if (busy.status$ | async; as status) {
      <div
        class="fixed inset-0 z-[1100] flex flex-col items-center justify-center gap-4
               bg-slate-950/80 pointer-events-auto"
        role="status"
        aria-live="polite"
        aria-busy="true"
      >
        <div class="loader" aria-hidden="true"></div>
        <p class="text-sm sm:text-md text-blue-50/90 tabular-nums">
          @if (status.current != null && status.total != null) {
            {{ 'busy.counted' | t: { action: (status.messageKey | t), current: status.current, total: status.total } }}
          } @else {
            {{ status.messageKey | t }}
          }
        </p>
      </div>
    }
  `,
  styles: `
    .loader {
      width: 65px;
      height: 40px;
      animation: l1 2s infinite linear;
    }
    @keyframes l1 {
      0%,
      25% {
        background: linear-gradient(#e50021 0 0) 50% 0 / 66% 100% no-repeat;
      }
      25.1%,
      50% {
        background:
          linear-gradient(#004ce4 0 0) 0 0 / 100% 50% no-repeat,
          linear-gradient(#004ce4 0 0) 0 0 / 33% 100% no-repeat;
      }
      50.1%,
      75% {
        background:
          linear-gradient(#00e622 0 0) 100% 0 / 66% 50% no-repeat,
          linear-gradient(#00e622 0 0) 0 100% / 66% 50% no-repeat;
      }
      75.1%,
      100% {
        background:
          linear-gradient(#9d0be6 0 0) 0 100% / 100% 50% no-repeat,
          linear-gradient(#9d0be6 0 0) 50% 0 / 33% 50% no-repeat;
      }
    }
  `
})
export class DeviceBusyOverlayComponent {
  constructor(readonly busy: BusyService) {}
}
