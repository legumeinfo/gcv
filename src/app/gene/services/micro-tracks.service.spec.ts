import { TestBed } from '@angular/core/testing';
import { HttpClient } from '@angular/common/http';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { firstValueFrom } from 'rxjs';

import { MicroTracksService } from './micro-tracks.service';
import { selectRouteParams } from '@gcv/store/selectors/router';
import { AppConfig, Server } from '@gcv/core/models';
import { getClusteredSelectedMicroTracks } from '@gcv/gene/store/selectors/micro-tracks';

function track(cluster: number, source = 'lis') {
  return {
    cluster,
    source,
    name: 'Gm01',
    genus: 'Glycine',
    species: 'max',
    length: 100,
    families: ['F'],
    genes: ['shared'],
  };
}

describe('MicroTracksService cluster tabs', () => {
  const config = AppConfig.instance;
  const saved = config.servers;
  let service: MicroTracksService;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        MicroTracksService,
        provideMockStore(),
        { provide: AppConfig, useValue: config },
        { provide: HttpClient, useValue: {} },
      ],
    });
    config.servers = [
      { id: 'lis', name: 'LIS', familyBase: 'legfed_v1_0' },
      { id: 'lis_fam3', name: 'LIS fam3', familyBase: 'Legume.fam3' },
    ] as Server[];
    store = TestBed.inject(MockStore);
    store.overrideSelector(getClusteredSelectedMicroTracks, []);
    store.overrideSelector(selectRouteParams, { lis: 'shared' });
    service = TestBed.inject(MicroTracksService);
  });

  afterEach(() => {
    config.servers = saved;
  });

  it('keeps the cluster order and omits suffixes for a single base', async () => {
    store.overrideSelector(getClusteredSelectedMicroTracks, [
      track(0),
      track(1),
      track(0),
    ]);
    expect([...(await firstValueFrom(service.getClusterTabs()))]).toEqual([
      [0, undefined],
      [1, undefined],
    ]);
  });

  it('labels each mixed-view tab from its own query tracks, even if cluster numbers change', () => {
    store.overrideSelector(selectRouteParams, {
      lis: 'shared',
      lis_fam3: 'shared',
    });
    const clustered = store.overrideSelector(getClusteredSelectedMicroTracks, [
      track(0, 'lis_fam3'),
      track(1),
      track(2),
    ]);
    let tabs: ReadonlyMap<number, string | undefined>;
    const subscription = service
      .getClusterTabs()
      .subscribe((value) => (tabs = value));
    expect([...tabs]).toEqual([
      [0, 'Legume.fam3'],
      [1, 'legfed_v1_0'],
      [2, 'legfed_v1_0'],
    ]);
    clustered.setResult([track(0)]);
    store.refreshState();
    expect([...tabs]).toEqual([[0, 'legfed_v1_0']]);
    subscription.unsubscribe();
  });

  it('opens no tabs before tracks load', async () => {
    expect((await firstValueFrom(service.getClusterTabs())).size).toBe(0);
  });
});
