// Angular
import {
  Component,
  DestroyRef,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
// app
import { AppConfig, Server } from '@gcv/core/models';

@Component({
  template: '',
  changeDetection: ChangeDetectionStrategy.Eager,
  standalone: false,
})
export class AbstractSearchWidgetComponent implements OnInit {
  protected _appConfig = inject(AppConfig);
  protected _activatedRoute = inject(ActivatedRoute);
  protected router = inject(Router);

  private readonly destroyRef = inject(DestroyRef);
  organismScope = '';
  model: { query: string; sources: string[] };
  organisms: string[];
  sources: Server[];

  constructor() {
    this.sources = this._appConfig.servers.filter((s) => s.search);
    this.model = { query: '', sources: this.sources.map((s) => s.id) };
    this.organisms = [
      ...new Set(this.sources.flatMap((s) => s.organisms ?? [])),
    ].sort();
  }

  ngOnInit(): void {
    this._activatedRoute.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.model.query = params['q'] ?? '';
        const raw = params['sources'];
        const ids = Array.isArray(raw) ? raw : raw?.split(',');
        this.model.sources = this.sources
          .filter((s) => !ids || ids.includes(s.id))
          .map((s) => s.id);
        this.organismScope = '';
      });
  }

  submit(): void {
    const query = this.model.query.trim();
    if (!query) return;
    const matching = this.sources.filter((s) =>
      s.organisms?.some((name) => name.toLowerCase() === query.toLowerCase()),
    );
    if (matching.length) {
      this.model.sources = matching.map((s) => s.id);
      this.organismScope =
        query + ' — ' + matching.map((s) => s.name).join(', ');
      this.model.query = '';
      return;
    }
    if (this.model.sources.length) {
      this.router.navigate(['/search'], {
        queryParams: { q: query, sources: this.model.sources.join(',') },
      });
    }
  }
}
