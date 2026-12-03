import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { ScriptService } from '@gcv/core/services';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { EffectsModule } from '@ngrx/effects';
import {
  RouterStateSerializer,
  NavigationActionTiming,
  StoreRouterConnectingModule,
} from '@ngrx/router-store';
import { StoreModule } from '@ngrx/store';
import { filter, firstValueFrom } from 'rxjs';
import { AppConfig, Server } from '@gcv/core/models';
import { QueryParamsGuard } from '@gcv/core/guards';
import { reducers } from '@gcv/store/reducers';
import { initialState } from '@gcv/store/reducers/router.reducer';
import { CustomRouterStateSerializer } from '@gcv/store/utils';
import { ExpandSearchWidgetComponent } from '@gcv/widgets/components/search/expand-search-widget.component';
import { WidgetsModule } from '@gcv/widgets/widgets.module';

@Component({ template: '' })
class GeneDestination {}

describe('federated navigation', () => {
  const config = AppConfig.instance;
  const saved = config.servers;
  beforeEach(() => {
    config.servers = ['lis', 'glycine', 'lis_fam3'].map(
      (id) =>
        ({
          id,
          name: id.toUpperCase(),
          familyBase: id === 'lis_fam3' ? 'Legume.fam3' : 'legfed_v1_0',
          search: { type: 'POST', url: '/api/' + id + '/search' },
        }) as Server,
    );
    TestBed.configureTestingModule({
      imports: [
        WidgetsModule,
        StoreModule.forRoot(reducers, {
          initialState: { routerReducer: initialState },
        }),
        EffectsModule.forRoot([]),
        StoreRouterConnectingModule.forRoot({
          navigationActionTiming: NavigationActionTiming.PostActivation,
        }),
      ],
      providers: [
        provideNoopAnimations(),
        ScriptService,
        { provide: AppConfig, useValue: config },
        {
          provide: RouterStateSerializer,
          useClass: CustomRouterStateSerializer,
        },
        QueryParamsGuard,
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'instructions', component: ExpandSearchWidgetComponent },
          {
            path: 'search',
            loadChildren: () =>
              import('@gcv/search/search.module').then((m) => m.SearchModule),
          },
          {
            path: 'gene',
            loadChildren: () =>
              import('@gcv/gene/gene-routing.module').then((m) => [
                { ...m.routes[0], component: GeneDestination },
              ]),
          },
        ]),
      ],
    });
  });
  afterEach(() => {
    config.servers = saved;
  });

  it('opens both overlapping records from header search with explicit analysis parameters', async () => {
    const harness = await RouterTestingHarness.create('/instructions');
    const header = harness.routeNativeElement.querySelector('form');
    header.querySelector<HTMLButtonElement>('button:last-child').click();
    harness.detectChanges();
    const input = header.querySelector('input');
    input.value = 'shared';
    input.dispatchEvent(new Event('input'));
    const router = TestBed.inject(Router);
    const navigation = () =>
      firstValueFrom(
        router.events.pipe(filter((e) => e instanceof NavigationEnd)),
      );
    const search = navigation();
    header.querySelector<HTMLButtonElement>('button[type=submit]').click();
    await search;
    expect(router.parseUrl(router.url).queryParams).toEqual({
      q: 'shared',
      sources: ['lis', 'glycine', 'lis_fam3'],
    });
    const http = TestBed.inject(HttpTestingController);
    for (const s of config.servers) {
      const req = http.expectOne(s.search.url);
      if (s.id === 'lis_fam3')
        req.flush('unavailable', { status: 503, statusText: 'Unavailable' });
      else req.flush({ genes: ['shared'], regions: [] });
    }
    harness.detectChanges();
    http.verify();
    expect(harness.routeNativeElement.textContent).toContain(
      'Failed sources: LIS_FAM3',
    );
    const table = harness.routeNativeElement.querySelector('table');
    expect(
      Array.from(table.querySelectorAll('th'), (th) => th.textContent.trim()),
    ).toEqual(['Select', 'Gene Name', 'Source']);
    const rows = Array.from(table.tBodies[0].rows);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      const source = row.cells[2].textContent.trim().toLowerCase();
      const href = router.parseUrl(
        row.cells[1].querySelector('a').getAttribute('href'),
      );
      expect(href.root.children.primary.segments[0].parameters).toEqual({
        [source]: 'shared',
      });
      expect(href.queryParams).toMatchObject({
        sources: ['lis', 'glycine'],
        algorithm: 'repeat',
        neighbors: '10',
      });
      row.cells[0].querySelector('input').click();
    }
    harness.detectChanges();
    const viewer = navigation();
    harness.routeNativeElement
      .querySelector<HTMLButtonElement>('button[type=submit]')
      .click();
    await viewer;
    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      neighbors: '10',
      sources: ['lis', 'glycine'],
    });
    expect(router.parseUrl(router.url).queryParams.q).toBeUndefined();
    expect(
      router.parseUrl(router.url).root.children.primary.segments[0].parameters,
    ).toEqual({ lis: 'shared', glycine: 'shared' });
  });

  it('shows a dismissible mixed-base notice and shares the selected sources in the path', async () => {
    const harness = await RouterTestingHarness.create('/search?q=shared');
    const http = TestBed.inject(HttpTestingController);
    for (const source of config.servers) {
      http
        .expectOne(source.search.url)
        .flush({ genes: ['shared'], regions: [] });
    }
    harness.detectChanges();
    const page = harness.routeNativeElement;
    const rows = Array.from(page.querySelector('table').tBodies[0].rows);
    const select = (id: string) => {
      rows
        .find((row) => row.cells[2].textContent.trim() === id.toUpperCase())
        .querySelector('input')
        .click();
      harness.detectChanges();
    };
    const toast = () => page.querySelector('.toast');
    select('lis');
    select('glycine');
    expect(toast()).toBeNull();
    select('lis_fam3');
    expect(toast().textContent).toContain('2 gene family bases');
    expect(toast().textContent).toContain('legfed_v1_0, Legume.fam3');
    expect(toast().parentElement.getAttribute('aria-live')).toBe('polite');
    toast().querySelector('button').click();
    harness.detectChanges();
    expect(toast()).toBeNull();
    select('glycine');
    expect(toast()).toBeNull();
    select('lis_fam3');
    select('lis_fam3');
    expect(toast()).toBeTruthy();
    select('lis_fam3');
    expect(toast()).toBeNull();
    select('lis_fam3');
    const router = TestBed.inject(Router);
    const navigation = firstValueFrom(
      router.events.pipe(filter((e) => e instanceof NavigationEnd)),
    );
    page.querySelector<HTMLButtonElement>('button[type=submit]').click();
    await navigation;
    expect(router.url.split('?')[0]).toBe('/gene;lis=shared;lis_fam3=shared');
    http.verify();
  });

  it('reconstructs the bases and tab titles when a shared gene link is opened directly', async () => {
    const observer = globalThis.ResizeObserver;
    const legend = config.macroLegend;
    globalThis.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
    config.macroLegend = { format: '{GENUS} {SPECIES}' };
    for (const s of config.servers) {
      for (const key of [
        'genes',
        'chromosome',
        'microSearch',
        'blocks',
      ] as const)
        s[key] = { type: 'POST', url: '/api/' + s.id + '/' + key };
    }
    try {
      const router = TestBed.inject(Router);
      router.resetConfig([
        {
          path: 'gene',
          loadChildren: () =>
            import('@gcv/gene/gene.module').then((m) => m.GeneModule),
        },
      ]);
      const harness = await RouterTestingHarness.create(
        '/gene;lis=shared;lis_fam3=shared',
      );
      const page = harness.routeNativeElement;
      expect(page.querySelector('.source-notice')).toBeNull();
      const http = TestBed.inject(HttpTestingController);
      function loadSource(s: Server) {
        const family = s.familyBase + '.test';
        http.expectOne(s.genes.url).flush({
          genes: [
            {
              name: 'shared',
              family,
              strand: 1,
              fmin: 10,
              fmax: 20,
              chromosome: 'chr1',
            },
          ],
        });
        http.expectOne(s.chromosome.url).flush({
          chromosome: {
            length: 100,
            genes: ['shared'],
            families: [family],
            genus: 'Glycine',
            species: 'max',
          },
        });
      }
      const finishSearches = (expected: Server[]) => {
        const requests = http
          .match((req) => req.url.endsWith('/microSearch'))
          .filter((req) => !req.cancelled);
        expect(requests.map((req) => req.request.url).sort()).toEqual(
          expected.map((s) => s.microSearch.url).sort(),
        );
        for (const request of requests) {
          const source = expected.find(
            (s) => s.microSearch.url === request.request.url,
          );
          expect(request.request.body.query).toEqual([
            source.familyBase + '.test',
          ]);
          request.flush({ tracks: [] });
        }
      };
      loadSource(config.servers[0]);
      loadSource(config.servers[2]);
      finishSearches(config.servers);
      harness.detectChanges();
      const titles = Array.from(
        page.querySelectorAll<HTMLElement>('.lm_tab'),
        (tab) => tab.title,
      );
      expect(titles).toContain('Micro Synteny Cluster 0 · legfed_v1_0');
      expect(titles).toContain('Micro Synteny Cluster 1 · Legume.fam3');
      await harness.navigateByUrl('/gene;lis=shared');
      loadSource(config.servers[0]);
      finishSearches(config.servers.slice(0, 2));
      harness.detectChanges();
      expect(
        harness.routeNativeElement.querySelector('.source-notice'),
      ).toBeNull();
      const tab = harness.routeNativeElement.querySelector<HTMLElement>(
        '.lm_tab[title^="Micro Synteny Cluster"]',
      );

      http.verify({ ignoreCancelled: true });
      expect(tab?.title).toBe('Micro Synteny Cluster 0');

      await harness.navigateByUrl('/gene;retired=shared');
      expect(
        harness.routeNativeElement
          .querySelector('.source-notice')
          ?.textContent.trim(),
      ).toBe('Unavailable sources: retired');
      http.verify({ ignoreCancelled: true });
    } finally {
      globalThis.ResizeObserver = observer;
      config.macroLegend = legend;
    }
  });

  it('populates defaults and replaces invalid values while preserving analysis overrides, figure state and pinned sources', async () => {
    const harness = await RouterTestingHarness.create(
      '/gene;lis=shared?q=shared&neighbors=10&algorithm=repeat&bregexp=&gap=-1&match=99xx&sources=lis&sources=retired',
    );
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      sources: ['lis', 'retired'],
      neighbors: '10',
      algorithm: 'repeat',
      bregexp: '',
      gap: '-1',
      match: '10',
    });
    await harness.navigateByUrl(
      '/gene;lis=shared?neighbors=23&fig=cl:lis@shared&score=30',
    );
    expect(router.parseUrl(router.url).queryParams).toMatchObject({
      neighbors: '23',
      sources: ['lis', 'glycine'],
      score: '30',
      fig: 'cl:lis@shared',
    });
  });

  it('hides a removed source even if its request finishes after the source filter changes', async () => {
    const harness = await RouterTestingHarness.create('/search?q=shared');
    const http = TestBed.inject(HttpTestingController);
    const [lis, glycine, fam3] = config.servers.map((s) =>
      http.expectOne(s.search.url),
    );
    lis.flush({ genes: ['shared'], regions: [] });
    await harness.navigateByUrl('/search?q=shared&sources=lis&sources=retired');
    glycine.flush({ genes: ['shared'], regions: [] });
    fam3.flush({ genes: ['late'], regions: [] });
    harness.detectChanges();
    const page = harness.routeNativeElement;
    expect(page.textContent).toContain('Unavailable sources: retired');
    expect(
      Array.from(page.querySelector('table').tBodies[0].rows, (row) =>
        row.cells[2].textContent.trim(),
      ),
    ).toEqual(['LIS']);
    http.verify();
  });
});
