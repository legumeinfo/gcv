// Angular
import { inject, NgModule } from '@angular/core';
import { Router, RouterModule, Routes } from '@angular/router';
// app
import { LegacyMultiRouteGuard, LegacySearchRouteGuard } from '@gcv/guards';

const routes: Routes = [
  {
    path: 'instructions',
    pathMatch: 'full',
    redirectTo: ({ queryParams, fragment }) =>
      inject(Router).createUrlTree(['/'], { queryParams, fragment }),
  },
  {
    path: 'gene',
    title: 'Genome Context Viewer',
    loadChildren: () =>
      import('@gcv/gene/gene.module').then((m) => m.GeneModule),
  },
  {
    path: 'search',
    title: 'Genome Context Viewer',
    loadChildren: () =>
      import('@gcv/search/search.module').then((m) => m.SearchModule),
  },
  // legacy URLs
  {
    canActivate: [LegacySearchRouteGuard],
    path: 'search/:gene',
    children: [],
  },
  {
    canActivate: [LegacySearchRouteGuard],
    path: 'search/:source/:gene',
    children: [],
  },
  {
    canActivate: [LegacyMultiRouteGuard],
    path: 'basic/:genes',
    children: [],
  },
  {
    canActivate: [LegacyMultiRouteGuard],
    path: 'multi/:genes',
    children: [],
  },
  // Home and documentation share the dashboard's presentation components.
  {
    path: '',
    loadChildren: () =>
      import('@gcv/instructions/instructions.module').then(
        (m) => m.InstructionsModule,
      ),
  },
];

@NgModule({
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'enabled',
      anchorScrolling: 'enabled',
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
