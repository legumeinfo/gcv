// Angular
import {
  OnInit,
  DestroyRef,
  Component,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable, map } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Store } from '@ngrx/store';
import { getFailed, getLoading } from '@gcv/search/store/selectors/search';
import { search } from '@gcv/search/store/actions/search.actions';
import { groupGenes } from '@gcv/search/models/group-genes';
// App
import { AppConfig, Server } from '@gcv/core/models';
import { SearchService } from '@gcv/search/services';

@Component({
  selector: 'gcv-search',
  styleUrls: ['search.component.scss'],
  templateUrl: 'search.component.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class SearchComponent implements OnInit {
  private _appConfig = inject(AppConfig);
  private _router = inject(Router);
  private _searchService = inject(SearchService);

  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly _store = inject(Store);
  loading = this._store.select(getLoading);
  failed = this._store.select(getFailed);
  model: any;
  sources: Server[];

  query: Observable<string>;
  resultGenes: Observable<ReturnType<typeof groupGenes>>;
  resultRegions: Observable<
    { source: string; gene: string; neighbors: number }[]
  >;
  private _sourceNameMap: any;

  constructor() {
    const _appConfig = this._appConfig;

    this.model = {
      neighbors: '',
      sources: _appConfig.servers
        .filter((s) => Object.prototype.hasOwnProperty.call(s, 'search'))
        .map((s) => s.id),
      selectedGenes: {},
    };
    this.sources = _appConfig.servers.filter((s) =>
      Object.prototype.hasOwnProperty.call(s, 'search'),
    );
    this._sourceNameMap = _appConfig.servers.reduce((accumulator, server) => {
      accumulator[server.id] = server.name;
      return accumulator;
    }, {});
  }

  ngOnInit() {
    this.query = this._searchService.getSearchQuery();
    this.resultGenes = this._searchService
      .getSearchResultGenes()
      .pipe(map(groupGenes));
    let previousQuery: string;
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const query = params.get('q');
        const ids = params.getAll('sources').flatMap((ids) => ids.split(','));
        this.model.sources = this.sources
          .filter((s) => !ids.length || ids.includes(s.id))
          .map((s) => s.id);
        if (query !== previousQuery) this.model.selectedGenes = {};
        for (const source of Object.keys(this.model.selectedGenes)) {
          if (!this.model.sources.includes(source))
            delete this.model.selectedGenes[source];
        }
        previousQuery = query;
      });
    this.resultRegions = this._searchService.getSearchResultRegions();
  }

  changeSources(sources: string[]): void {
    const ids = sources.length ? sources : this.sources.map((s) => s.id);
    this._router.navigate([], {
      relativeTo: this.route,
      queryParams: { sources: ids.join(',') },
      queryParamsHandling: 'merge',
    });
  }

  retry(source: string): void {
    this._store.dispatch(
      search({ query: this.route.snapshot.queryParamMap.get('q'), source }),
    );
  }

  toggleGene(event, gene: string, source: string): void {
    if (event.target.checked) {
      if (
        !Object.prototype.hasOwnProperty.call(this.model.selectedGenes, source)
      ) {
        this.model.selectedGenes[source] = new Set();
      }
      this.model.selectedGenes[source].add(gene);
    } else {
      this.model.selectedGenes[source].delete(gene);
      if (this.model.selectedGenes[source].size == 0) {
        delete this.model.selectedGenes[source];
      }
    }
  }

  viewGenes(): void {
    const reducer = (accumulator, [key, value]) => {
      accumulator[key] = Array.from(value);
      return accumulator;
    };
    const geneMatrix = Object.entries(this.model.selectedGenes).reduce(
      reducer,
      {},
    );
    const queryParams = {};
    // TODO: should this use and be validated by the query params form or have
    // its own form?
    if (!isNaN(this.model.neighbors)) {
      const neighbors = parseInt(this.model.neighbors);
      if (neighbors > 0) {
        queryParams['neighbors'] = neighbors;
      }
    }
    this._router.navigate(['/gene', geneMatrix], { queryParams });
  }

  canSubmit(): boolean {
    return Object.keys(this.model.selectedGenes).length > 0;
  }

  getServerName(id: string): string {
    if (id in this._sourceNameMap) {
      return this._sourceNameMap[id];
    }
    return '';
  }

  geneSourceToRouterGeneMatrix(
    gene: string,
    source: string,
  ): { [key: string]: string } {
    const geneMatrix = {};
    geneMatrix[source] = gene;
    return geneMatrix;
  }
}
