import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterOutlet } from '@angular/router';
import { TPipe } from '../i18n/t.pipe';
import { Subscription } from 'rxjs';

import { GifGridInfiniteComponent } from './gif-grid-infinite.component';
import { FavoritesComponent } from './favorites.component';
import { PlaylistsComponent } from './playlists.component';
import { SettingsComponent } from './settings.component';
import { CurrentGifComponent } from './current-gif.component';
import { PlaybackControlsComponent } from './playback-controls.component';
import { WelcomeToastComponent } from './welcome-toast.component';
import { AppNavBarComponent } from './app-nav-bar.component';
import { DeviceBusyOverlayComponent } from './device-busy-overlay.component';
import { ModalService } from '../services/modal.service';
import { WelcomeService } from '../services/welcome.service';
import { BusyService } from '../services/busy.service';

@Component({
  selector: 'app-home-page',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterOutlet,
    TPipe,
    GifGridInfiniteComponent,
    FavoritesComponent,
    PlaylistsComponent,
    CurrentGifComponent,
    PlaybackControlsComponent,
    WelcomeToastComponent,
    AppNavBarComponent,
    DeviceBusyOverlayComponent
  ],
  templateUrl: './home-page.component.html'
})
export class HomePageComponent implements OnInit, OnDestroy {
  showWelcomeToast = false;
  deviceBusy = false;

  private busySub?: Subscription;

  constructor(
    private modal: ModalService,
    private welcome: WelcomeService,
    private busy: BusyService
  ) {}

  ngOnInit(): void {
    this.showWelcomeToast = this.welcome.shouldShow();
    this.busySub = this.busy.busy$.subscribe(busy => {
      this.deviceBusy = busy;
    });
  }

  ngOnDestroy(): void {
    this.busySub?.unsubscribe();
  }

  onWelcomeDismiss(): void {
    this.welcome.dismiss();
    this.showWelcomeToast = false;
  }

  showWelcome(): void {
    this.showWelcomeToast = true;
  }

  onNavAnchorClick(): void {
    if (this.showWelcomeToast) {
      this.onWelcomeDismiss();
    }
  }

  async openConfigDialog() {
    await this.modal.open(SettingsComponent, undefined, { fullHeightMobile: true });
  }
}
