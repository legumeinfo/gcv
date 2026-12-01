// Angular
import {
  Component,
  OnInit,
  ChangeDetectionStrategy,
  inject,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
// NgRx
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DestroyRef } from '@angular/core';
import {
  sourceOverride,
  sourceParamParsers,
} from '@gcv/core/models/params/source.model';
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

  private destroyRef = inject(DestroyRef);
  model: any;
  sources: Server[];

  constructor() {
    const _appConfig = this._appConfig;

    this.model = {
      query: '',
      sources: _appConfig.servers
        .filter((s) => Object.prototype.hasOwnProperty.call(s, 'search'))
        .map((s) => s.id),
    };
    this.sources = _appConfig.servers.filter((s) =>
      Object.prototype.hasOwnProperty.call(s, 'search'),
    );
  }

  ngOnInit(): void {
    this._activatedRoute.queryParams
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((params) => {
        this.model.query = params.q ?? '';
        const ids = this.sources.map((s) => s.id);
        this.model.sources =
          params.q && params.sources !== undefined
            ? ids.filter((id) =>
                sourceParamParsers.sources(params.sources).includes(id),
              )
            : ids;
      });
  }

  submit(): void {
    const q = this.model.query.trim();
    if (q && this.model.sources.length) {
      const sources = sourceOverride(
        this.model.sources,
        this.sources.map((s) => s.id),
      );
      this.router.navigate(['/search'], { queryParams: { q, sources } });
    }
  }
}
