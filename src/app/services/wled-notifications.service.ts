import { Injectable } from '@angular/core';
import { ModalService } from './modal.service';
import { HtmlModalContentComponent } from '../components/html-modal-content-component';

/** Every message the WLED feature shows to the user, in one place. */
@Injectable({ providedIn: 'root' })
export class WledNotificationsService {
  constructor(private modal: ModalService) { }

  missingDeviceIp(): void {
    this.show('Configure the WLED device IP address in <i class="fas fa-cog"></i> Settings first.');
  }

  notEnoughSpaceForGif(): void {
    this.show('Not enough free space on the device for the GIF.');
  }

  gifUploadFailed(): void {
    this.show('Failed to upload the GIF to the device.');
  }

  playlistOutOfSpace(): void {
    this.show('Not enough free space on the device to play this playlist.');
  }

  playlistGifsSkipped(skipped: string[], playable: number, total: number): void {
    this.show(
      `Some GIFs were skipped due to limited device storage: <strong>${skipped.join(', ')}</strong>. `
      + `Playing ${playable} of ${total}.`
    );
  }

  playlistUploadsFailed(): void {
    this.show('Could not upload any GIF from this playlist to the device. Please try again.');
  }

  playlistUploadsPartiallyFailed(failed: string[]): void {
    this.show(
      `Some uploads failed or could not be verified on the device: <strong>${failed.join(', ')}</strong>. `
      + 'Continuing with available GIF(s).'
    );
  }

  notEnoughPresetSlots(): void {
    this.show(
      'Cannot play this playlist: not enough free preset slots on the WLED device. '
      + 'Free some presets (or reduce playlist size) and try again.'
    );
  }

  presetsUpdateFailed(): void {
    this.show('Failed to update presets on the WLED device. Please try again.');
  }

  mixedContentBlocked(): void {
    void this.modal.open(HtmlModalContentComponent, {
      html: `
      <p class="text-2xl">Oops! 😕</p>
      <p>The request couldn't reach your device. Please double-check that the IP address is correct and your device is reachable. If you keep receiving this error, it is likely caused by the mixed-content security policy.</p>
      <p class="mt-2 text-lg">❓ What now?</p>
      <p>You can try disabling this policy clicking on the site-settings icon (on the left of the URL top bar) > Site settings > Insecure content > Allow, and then refresh the page.</p>
      <p class="mt-2 text-lg">Why is it blocked? Is it safe to allow the content?</p>
      <p>As you are loading this application from a secure HTTPS context (GitHub Pages) and it is trying to reach your WLED device in an insecure HTTP context (it does not have a SSL certificate), the browser blocks the requests the application make to the device. Disabling this feature you are allowing the application to reach your device. Is is safe in this context, but you should not be doing it everywhere if you don't know what if could affect.</p>
    `
    });
  }

  private show(message: string): void {
    void this.modal.open(HtmlModalContentComponent, { html: `<p class="mx-3">${message}</p>` });
  }
}
