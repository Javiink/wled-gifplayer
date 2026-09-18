import {
  AfterViewInit,
  Component,
  ElementRef,
  NgZone,
  OnDestroy,
  OnInit,
  ViewChild
} from '@angular/core';
import { TPipe } from '../i18n/t.pipe';
import { GifFile } from '../models/gif.model';
import { GifService } from '../services/gif.service';
import { ModalService } from '../services/modal.service';
import { GifItemComponent } from './gif-item.component';
import { TooltipDirective } from './tooltip/tooltip.directive';

/** Must match `.gif-grid` in styles.css: minmax(96px, 1fr) + gap-4 (16px). */
const MIN_ITEM_PX = 96;
const GAP_PX = 16;
const ROW_BUFFER = 3;

@Component({
  selector: 'app-gif-grid-infinite',
  standalone: true,
  imports: [GifItemComponent, TPipe, TooltipDirective],
  template: `
    <div>
      <div class="mb-2 flex items-center gap-2">
        <h2 class="text-xl font-semibold min-w-0">
          <i class="fas fa-images text-cyan-500"></i> {{ 'nav.allAnimations' | t }}
        </h2>
        <button
          type="button"
          (click)="openRandomPlaylist()"
          [disabled]="allGifs.length === 0"
          [appTooltip]="'playlist.randomButton' | t"
          [attr.aria-label]="'playlist.randomButton' | t"
          class="shrink-0 inline-flex items-center justify-center rounded p-1.5
                 cursor-pointer transition-colors
                 bg-cyan-800 hover:bg-cyan-700 ring-1 ring-cyan-600/70 text-cyan-100
                 disabled:opacity-50 disabled:cursor-not-allowed
                 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400">
          <i class="fas fa-wand-magic-sparkles text-sm" aria-hidden="true"></i>
        </button>
      </div>
      <div
        #grid
        class="grid gap-4 gif-grid"
        [style.paddingTop.px]="padTop"
        [style.paddingBottom.px]="padBottom">
        @for (gif of windowGifs; track gif.file) {
          <app-gif-item [gif]="gif"></app-gif-item>
        }
      </div>
    </div>
  `
})
export class GifGridInfiniteComponent implements OnInit, AfterViewInit, OnDestroy {
  @ViewChild('grid') gridRef!: ElementRef<HTMLElement>;

  allGifs: GifFile[] = [];
  windowGifs: GifFile[] = [];
  padTop = 0;
  padBottom = 0;

  private columns = 1;
  private itemSize = MIN_ITEM_PX;
  private rowStride = MIN_ITEM_PX + GAP_PX;
  private resizeObserver?: ResizeObserver;
  private scrollRaf = 0;
  private destroyed = false;
  private readonly onScroll = () => this.scheduleUpdate();
  private readonly onWinResize = () => this.scheduleUpdate();

  constructor(
    protected gifService: GifService,
    private zone: NgZone,
    private modal: ModalService
  ) {}

  async openRandomPlaylist(): Promise<void> {
    if (this.allGifs.length === 0) return;
    const { RandomPlaylistModalComponent } = await import('./random-playlist-modal.component');
    await this.modal.open(RandomPlaylistModalComponent, { source: 'all' });
  }

  ngOnInit(): void {
    this.gifService.loadAllGifs().subscribe(gifs => {
      this.allGifs = gifs;
      // Geometry may not be ready yet; AfterViewInit will remeasure.
      this.updateWindow();
    });
  }

  ngAfterViewInit(): void {
    const gridEl = this.gridRef.nativeElement;

    this.zone.runOutsideAngular(() => {
      this.resizeObserver = new ResizeObserver(() => this.scheduleUpdate());
      this.resizeObserver.observe(gridEl);
      window.addEventListener('scroll', this.onScroll, { passive: true });
      window.addEventListener('resize', this.onWinResize, { passive: true });
    });

    this.remeasure(gridEl);
    this.updateWindow();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.resizeObserver?.disconnect();
    window.removeEventListener('scroll', this.onScroll);
    window.removeEventListener('resize', this.onWinResize);
    if (this.scrollRaf) {
      cancelAnimationFrame(this.scrollRaf);
    }
  }

  private scheduleUpdate(): void {
    if (this.scrollRaf || this.destroyed) return;
    this.scrollRaf = requestAnimationFrame(() => {
      this.scrollRaf = 0;
      if (this.destroyed) return;
      const gridEl = this.gridRef?.nativeElement;
      if (gridEl) {
        this.remeasure(gridEl);
      }
      this.zone.run(() => this.updateWindow());
    });
  }

  private remeasure(gridEl: HTMLElement): void {
    const width = gridEl.clientWidth;
    if (width <= 0) return;

    const columns = Math.max(1, Math.floor((width + GAP_PX) / (MIN_ITEM_PX + GAP_PX)));
    const itemSize = (width - GAP_PX * (columns - 1)) / columns;
    const rowStride = itemSize + GAP_PX;

    this.columns = columns;
    this.itemSize = itemSize;
    this.rowStride = rowStride;
  }

  private updateWindow(): void {
    const total = this.allGifs.length;
    if (total === 0) {
      this.windowGifs = [];
      this.padTop = 0;
      this.padBottom = 0;
      return;
    }

    const gridEl = this.gridRef?.nativeElement;
    if (!gridEl) {
      // First paint before view init: show a small initial slice.
      this.windowGifs = this.allGifs.slice(0, Math.min(total, this.columns * 8));
      this.padTop = 0;
      this.padBottom = 0;
      return;
    }

    const columns = this.columns;
    const rowStride = this.rowStride;
    const totalRows = Math.ceil(total / columns);

    // Border-box top of the grid. Row r sits at gridTop + r * rowStride
    // (padding-top pushes rendered items down to match that).
    const gridTop = gridEl.getBoundingClientRect().top + window.scrollY;
    const viewportTop = window.scrollY;
    const viewportBottom = viewportTop + window.innerHeight;

    let rowStart = Math.floor((viewportTop - gridTop) / rowStride) - ROW_BUFFER;
    let rowEnd = Math.ceil((viewportBottom - gridTop) / rowStride) + ROW_BUFFER;

    rowStart = Math.max(0, rowStart);
    rowEnd = Math.min(totalRows, Math.max(rowStart, rowEnd));

    const startIndex = rowStart * columns;
    const endIndex = Math.min(total, rowEnd * columns);

    this.padTop = rowStart * rowStride;
    const rowsAfter = totalRows - rowEnd;
    // Last row may be shorter; keep bottom spacer using full row strides for simplicity.
    this.padBottom = Math.max(0, rowsAfter * rowStride);

    this.windowGifs = this.allGifs.slice(startIndex, endIndex);
  }
}
