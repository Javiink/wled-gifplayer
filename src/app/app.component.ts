import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { ShareDeepLinkService } from './services/share-deep-link.service';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [RouterOutlet],
  template: `<router-outlet />`
})
export class AppComponent {
  // Construct early so NavigationEnd opens share modals on cold load.
  constructor(_shareDeepLink: ShareDeepLinkService) {}
}
