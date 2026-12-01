import { Injectable, inject } from '@angular/core';
import { FormControl } from '@angular/forms';
import {
  ActivatedRouteSnapshot,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { sourceParamParsers } from '@gcv/core/models/params/source.model';

@Injectable()
export class QueryParamsGuard {
  private router = inject(Router);

  canActivate(
    route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot,
  ): UrlTree | boolean {
    const { paramParsers, paramValidators, defaults, search } = route.data;
    const tree = this.router.parseUrl(state.url);
    const query = {};
    for (const [key, raw] of Object.entries(route.queryParams)) {
      if (key === 'q' && search && typeof raw === 'string' && raw)
        query[key] = raw;
      if (!Object.prototype.hasOwnProperty.call(paramParsers, key)) continue;
      if (key === 'sources') {
        // Retired IDs stay explicit. Selectors remove them from requests.
        query[key] = sourceParamParsers.sources(raw).join(',');
        continue;
      }
      if (key !== 'fig' && typeof raw !== 'string') continue;
      const value = paramParsers[key](raw);
      if (
        new FormControl(raw, paramValidators[key]).valid &&
        value !== defaults[key]
      ) {
        query[key] = raw;
      }
    }
    tree.queryParams = query;
    return this.router.serializeUrl(tree) === state.url ? true : tree;
  }
}
