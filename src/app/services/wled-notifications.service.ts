import { Injectable, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { ModalService } from './modal.service';
import { HtmlModalContentComponent } from '../components/html-modal-content-component';

/** Every message the WLED feature shows to the user, in one place. */
@Injectable({ providedIn: 'root' })
export class WledNotificationsService {
  private readonly t = inject(TranslocoService);

  constructor(private modal: ModalService) { }

  missingDeviceIp(): void {
    this.show(this.t.translate('notifications.missingDeviceIp'));
  }

  notEnoughSpaceForGif(): void {
    this.show(this.t.translate('notifications.notEnoughSpaceForGif'));
  }

  gifDeleteFailed(): void {
    this.show(this.t.translate('notifications.gifDeleteFailed'));
  }

  gifUploadFailed(): void {
    this.show(this.t.translate('notifications.gifUploadFailed'));
  }

  playlistOutOfSpace(): void {
    this.show(this.t.translate('notifications.playlistOutOfSpace'));
  }

  playlistGifsSkipped(skipped: string[], playable: number, total: number): void {
    this.show(
      this.t.translate('notifications.playlistGifsSkipped', {
        names: skipped.join(', '),
        playable,
        total
      })
    );
  }

  playlistUploadsFailed(): void {
    this.show(this.t.translate('notifications.playlistUploadsFailed'));
  }

  playlistUploadsPartiallyFailed(failed: string[]): void {
    this.show(
      this.t.translate('notifications.playlistUploadsPartiallyFailed', {
        names: failed.join(', ')
      })
    );
  }

  notEnoughPresetSlots(): void {
    this.show(this.t.translate('notifications.notEnoughPresetSlots'));
  }

  presetsUpdateFailed(): void {
    this.show(this.t.translate('notifications.presetsUpdateFailed'));
  }

  mixedContentBlocked(): void {
    const tr = (key: string) => this.t.translate(key);
    void this.modal.open(HtmlModalContentComponent, {
      html: `
      <p class="text-2xl">${tr('notifications.mixedContent.title')}</p>
      <p>${tr('notifications.mixedContent.p1')}</p>
      <p class="mt-2 text-lg">${tr('notifications.mixedContent.whatNow')}</p>
      <p>${tr('notifications.mixedContent.p2')}</p>
      <p class="mt-2 text-lg">${tr('notifications.mixedContent.whyTitle')}</p>
      <p>${tr('notifications.mixedContent.p3')}</p>
    `
    });
  }

  private show(message: string): void {
    void this.modal.open(HtmlModalContentComponent, { html: `<p class="mx-3">${message}</p>` });
  }
}
