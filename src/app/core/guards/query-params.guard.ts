import { Injectable, inject } from '@angular/core';
import { FormControl } from '@angular/forms';
import {
  ActivatedRouteSnapshot,
  PRIMARY_OUTLET,
  Router,
  RouterStateSnapshot,
  UrlTree,
} from '@angular/router';
import { AppConfig } from '@gcv/core/models';
import {
  comparisonSources,
  sourceParamParsers,
} from '@gcv/core/models/params/source.model';

@Injectable()
export class QueryParamsGuard {
  private router = inject(Router);

  canActivate(
    route: ActivatedRouteSnapshot,
    state: RouterStateSnapshot,
  ): UrlTree | boolean {
    const { paramParsers, paramValidators, defaults, search } = route.data;
    const tree = this.router.parseUrl(state.url);
    const matrix =
      tree.root.children[PRIMARY_OUTLET]?.segments[0]?.parameters ?? {};
    const configured = AppConfig.getServerIDs();
    const sources = search
      ? configured
      : comparisonSources(configured.filter((id) => id in matrix));
    const query = { ...defaults, sources: sources.length ? sources : '' };
    for (const [key, raw] of Object.entries(route.queryParams)) {
      if (key === 'q' && search && typeof raw === 'string' && raw)
        query[key] = raw;
      if (!Object.prototype.hasOwnProperty.call(paramParsers, key)) continue;
      if (key === 'sources') {
        // Retired IDs stay explicit. Selectors remove them from requests.
        const ids = sourceParamParsers.sources(raw);
        query[key] = ids.length ? ids : '';
        continue;
      }
      if (key !== 'fig' && typeof raw !== 'string') continue;
      if (new FormControl(raw, paramValidators[key]).valid) {
        query[key] = raw;
      }
    }
    tree.queryParams = query;
    return this.router.serializeUrl(tree) === state.url ? true : tree;
  }
}
