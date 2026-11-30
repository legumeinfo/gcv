// Angular
import { Injectable, inject } from '@angular/core';
import {
  ActivatedRouteSnapshot,
  NavigationExtras,
  Router,
  UrlTree,
} from '@angular/router';
// app
import { AppConfig } from '@gcv/core/models';

@Injectable()
export class LegacySearchRouteGuard {
  private _appConfig = inject(AppConfig);
  private _router = inject(Router);

  canActivate(route: ActivatedRouteSnapshot): UrlTree {
    let url = '/';
    const params = {};
    if ('gene' in route.params) {
      if (!route.params.source && this._appConfig.servers.length > 1) {
        return this._router.createUrlTree(['/search'], {
          queryParams: {
            ...route.queryParams,
            q: route.params.gene,
            sources: this._appConfig.getServerIDs().join(','),
          },
        });
      }
      url += 'gene';
      const source =
        route.params.source || this._appConfig.getDefaultServer().id;
      const gene = route.params.gene;
      params[source] = gene;
    }
    const path = [url, params];
    const extras: NavigationExtras = {
      queryParams: route.queryParams,
      queryParamsHandling: 'merge',
    };
    return this._router.createUrlTree(path, extras);
  }
}
