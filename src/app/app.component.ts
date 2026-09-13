import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';

// Components
import { GifGridInfiniteComponent } from './components/gif-grid-infinite.component';
import { FavoritesComponent } from './components/favorites.component';
import { PlaylistsComponent } from './components/playlists.component';
import { SettingsComponent } from './components/settings.component';
import { CurrentGifComponent } from './components/current-gif.component';
import { PlaybackControlsComponent } from './components/playback-controls.component';
import { WelcomeToastComponent } from './components/welcome-toast.component';
import { AppNavBarComponent } from './components/app-nav-bar.component';
import { DeviceBusyOverlayComponent } from './components/device-busy-overlay.component';
import { ModalService } from './services/modal.service';
import { WelcomeService } from './services/welcome.service';
import { BusyService } from './services/busy.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    GifGridInfiniteComponent,
    FavoritesComponent,
    PlaylistsComponent,
    CurrentGifComponent,
    PlaybackControlsComponent,
    WelcomeToastComponent,
    AppNavBarComponent,
    DeviceBusyOverlayComponent
  ],
  templateUrl: 'app.component.html'
})
export class AppComponent implements OnInit, OnDestroy {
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
    await this.modal.open(SettingsComponent);
  }
}
