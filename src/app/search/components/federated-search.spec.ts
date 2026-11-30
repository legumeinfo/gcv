import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Component } from '@angular/core';
import { NavigationEnd, Router, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { filter, firstValueFrom } from 'rxjs';
import { EffectsModule } from '@ngrx/effects';
import { StoreModule } from '@ngrx/store';
import {
  RouterStateSerializer,
  StoreRouterConnectingModule,
} from '@ngrx/router-store';
import { AppConfig, Server } from '@gcv/core/models';
import { QueryParamsGuard } from '@gcv/core/guards';
import { reducers } from '@gcv/store/reducers';
import { initialState } from '@gcv/store/reducers/router.reducer';
import { CustomRouterStateSerializer } from '@gcv/store/utils';

@Component({ template: '' })
class TestGenePage {}

// Exercise the lazy route, effects, cache, template and links using two HTTP responders.
it('retains each dataset record across partial failure, retry and changes of scope', async () => {
  const config = AppConfig.instance;
  config.servers = ['lis', 'glycine'].map(
    (id) =>
      ({
        id,
        name: id,
        search: { type: 'POST', url: '/api/' + id + '/search' },
      }) as Server,
  );
  TestBed.configureTestingModule({
    imports: [
      StoreModule.forRoot(reducers, {
        initialState: { routerReducer: initialState },
      }),
      StoreRouterConnectingModule.forRoot(),
      EffectsModule.forRoot([]),
    ],
    providers: [
      provideRouter([
        { path: 'gene', component: TestGenePage },
        {
          path: 'search',
          loadChildren: () =>
            import('../search.module').then((m) => m.SearchModule),
        },
      ]),
      { provide: RouterStateSerializer, useClass: CustomRouterStateSerializer },
      { provide: AppConfig, useValue: config },
      QueryParamsGuard,
      provideHttpClient(),
      provideHttpClientTesting(),
    ],
  });
  const harness = await RouterTestingHarness.create(
    '/search?q=shared&sources=lis,glycine',
  );
  const http = TestBed.inject(HttpTestingController);
  const root = harness.routeNativeElement;
  const links = () =>
    Array.from(root.querySelectorAll('td a')).map((a) =>
      a.getAttribute('href'),
    );
  const statuses = () => root.querySelector('[aria-live]').textContent;
  http
    .expectOne('/api/glycine/search')
    .flush({ genes: ['shared'], regions: [] });
  http
    .expectOne('/api/lis/search')
    .flush(null, { status: 503, statusText: 'Unavailable' });
  harness.detectChanges();
  expect(statuses()).toContain('lis unavailable');
  expect(links()).toEqual(['/gene;glycine=shared']);
  (root.querySelector('[aria-live] button') as HTMLButtonElement).click();
  http
    .expectOne('/api/lis/search')
    .flush({ genes: ['shared', 'shared'], regions: [] });
  harness.detectChanges();
  expect(links()).toEqual(['/gene;glycine=shared', '/gene;lis=shared']);
  expect(root.querySelectorAll('tbody tr')).toHaveLength(1);
  for (const input of root.querySelectorAll<HTMLInputElement>(
    'input[type=checkbox]',
  ))
    input.click();
  await harness.navigateByUrl('/search?q=shared&sources=glycine');
  harness.detectChanges();
  expect(links()).toEqual(['/gene;glycine=shared']);
  await harness.navigateByUrl('/search?q=shared&sources=glycine,lis');
  harness.detectChanges();
  const selected = root.querySelectorAll<HTMLInputElement>(
    'input[type=checkbox]',
  );
  expect([...selected].map((input) => input.checked)).toEqual([true, false]);
  selected[1].click();
  const router = TestBed.inject(Router);
  const navigation = firstValueFrom(
    router.events.pipe(filter((e) => e instanceof NavigationEnd)),
  );
  root.querySelector<HTMLButtonElement>('button[type=submit]').click();
  await navigation;
  expect(router.url).toBe('/gene;glycine=shared;lis=shared');
  http.verify();
});
