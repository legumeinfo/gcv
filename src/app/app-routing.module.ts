// Angular
import { inject, Injectable, NgModule } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { AppConfig } from '@gcv/core/models';
import {
  Router,
  RouterModule,
  RouterStateSnapshot,
  Routes,
  TitleStrategy,
} from '@angular/router';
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
    loadChildren: () =>
      import('@gcv/gene/gene.module').then((m) => m.GeneModule),
  },
  {
    path: 'search',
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

@Injectable()
class GcvTitleStrategy extends TitleStrategy {
  private readonly config = inject(AppConfig);
  private readonly title = inject(Title);

  override updateTitle(snapshot: RouterStateSnapshot): void {
    const page = this.buildTitle(snapshot);
    const site = this.config.brand.shortTitle;
    this.title.setTitle(page ? `${page} - ${site}` : site);
  }
}

@NgModule({
  providers: [{ provide: TitleStrategy, useClass: GcvTitleStrategy }],
  imports: [
    RouterModule.forRoot(routes, {
      scrollPositionRestoration: 'enabled',
      anchorScrolling: 'enabled',
    }),
  ],
  exports: [RouterModule],
})
export class AppRoutingModule {}
