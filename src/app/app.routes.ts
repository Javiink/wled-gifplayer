import { Routes } from '@angular/router';
import { HomePageComponent } from './components/home-page.component';
import { EmptyRouteComponent } from './components/empty-route.component';

/**
 * HomePage is the parent so navigating / ↔ /gif/:filename does not remount the grid.
 * Child EmptyRouteComponent only exists to activate the URL segment.
 */
export const routes: Routes = [
  {
    path: '',
    component: HomePageComponent,
    children: [
      { path: '', pathMatch: 'full', component: EmptyRouteComponent },
      { path: 'gif/:filename', component: EmptyRouteComponent },
      // Futuro: { path: 'playlist/:id', component: EmptyRouteComponent },
    ],
  },
];
