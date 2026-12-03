import { initialState as geneDefaults } from '@gcv/gene/store/reducers/params.reducer';
import {
  comparisonSources,
  familyBaseLabel,
  queryFamilyBases,
  sourceParamParsers,
} from '@gcv/core/models/params/source.model';
// Angular
import {
  DestroyRef,
  OnInit,
  Component,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import { Observable } from 'rxjs';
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
  private destroyRef = inject(DestroyRef);
  private route = inject(ActivatedRoute);
  unavailable: string[] = [];
  selectedBases: string[] = [];
  showComparisonToast = false;
  private _router = inject(Router);
  private _searchService = inject(SearchService);

  failed = this._searchService.getFailedSources();

  model: any;
  sources: Server[];

  query: Observable<string>;
  resultGenes: Observable<{ source: string; name: string }[]>;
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
    this.route.queryParamMap
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        const requested = sourceParamParsers.sources(params.getAll('sources'));
        this.unavailable = requested.filter(
          (id) => !this._appConfig.getServerIDs().includes(id),
        );
      });
    this.query = this._searchService.getSearchQuery();
    this.resultGenes = this._searchService.getSearchResultGenes();
    this.resultGenes
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((genes) => {
        for (const [source, selected] of Object.entries(
          this.model.selectedGenes,
        ) as [string, Set<string>][]) {
          const visible = new Set(
            genes.filter((g) => g.source === source).map((g) => g.name),
          );
          for (const name of selected)
            if (!visible.has(name)) selected.delete(name);
          if (!selected.size) delete this.model.selectedGenes[source];
        }
        this.updateComparisonToast();
      });
    this.resultRegions = this._searchService.getSearchResultRegions();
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
    this.updateComparisonToast();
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
    const queryParams = this.geneLinkParams(Object.keys(geneMatrix));
    this._router.navigate(['/gene', geneMatrix], { queryParams });
  }

  geneLinkParams(references: string[], regionNeighbors?: number) {
    const sources = comparisonSources(references, this.model.sources);
    const neighbors = regionNeighbors ?? Number(this.model.neighbors);
    return {
      ...geneDefaults,
      sources: sources.length ? sources : '',
      ...(Number.isInteger(neighbors) && neighbors > 0 ? { neighbors } : {}),
    };
  }

  canSubmit(): boolean {
    const references = Object.keys(this.model.selectedGenes);
    return (
      references.length > 0 &&
      references.every(
        (id) => comparisonSources([id], this.model.sources).length > 0,
      )
    );
  }

  eligibleSource(id: string): boolean {
    return (
      comparisonSources(Object.keys(this.model.selectedGenes), [id]).length > 0
    );
  }

  private updateComparisonToast(): void {
    const bases = queryFamilyBases(Object.keys(this.model.selectedGenes));
    if (bases.size !== this.selectedBases.length) {
      this.showComparisonToast = bases.size > 1;
    }
    this.selectedBases = Array.from(bases, familyBaseLabel);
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
