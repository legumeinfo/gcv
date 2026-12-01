import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { EffectsModule } from '@ngrx/effects';
import {
  RouterStateSerializer,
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
          familyBase: id === 'lis_fam3' ? 'fam3' : 'legfed',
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
        StoreRouterConnectingModule.forRoot(),
      ],
      providers: [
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

  it('opens both overlapping records from header search without carrying search or analysis defaults', async () => {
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
    expect(router.url).toBe('/search?q=shared');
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
      expect(row.cells[1].querySelector('a').getAttribute('href')).toBe(
        '/gene;' + source + '=shared',
      );
      row.cells[0].querySelector('input').click();
    }
    harness.detectChanges();
    const viewer = navigation();
    harness.routeNativeElement
      .querySelector<HTMLButtonElement>('button[type=submit]')
      .click();
    await viewer;
    expect(router.url.split('?')).toHaveLength(1);
    expect(
      router.parseUrl(router.url).root.children.primary.segments[0].parameters,
    ).toEqual({ lis: 'shared', glycine: 'shared' });
  });

  it('drops defaults and invalid values while preserving analysis overrides, figure state and pinned sources', async () => {
    const harness = await RouterTestingHarness.create(
      '/gene;lis=shared?q=shared&neighbors=10&algorithm=repeat&bregexp=&gap=-1&match=99xx&sources=lis&sources=retired',
    );
    const router = TestBed.inject(Router);
    expect(router.parseUrl(router.url).queryParams).toEqual({
      sources: 'lis,retired',
    });
    await harness.navigateByUrl(
      '/gene;lis=shared?neighbors=23&fig=cl:lis@shared&score=30',
    );
    expect(router.parseUrl(router.url).queryParams).toEqual({
      neighbors: '23',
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
