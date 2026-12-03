import { AppConfig, Server } from '@gcv/core/models';
import {
  getClusteredAndAlignedSelectedMicroTracks,
  getClusteredSelectedMicroTracks,
} from '@gcv/gene/store/selectors/micro-tracks/clustered-and-aligned-micro-tracks.selector';
import { queryNeighborhoods } from './query-neighborhood';
import { Track } from './track.model';

const config = AppConfig.instance,
  servers = config.servers;
beforeEach(() => {
  config.servers = ['glycine', 'lis', 'fam3', 'legacy'].map(
    (id) =>
      ({
        id,
        familyBase: { glycine: 'legfed', lis: 'legfed', fam3: 'fam3' }[id],
      }) as Server,
  );
});
afterEach(() => {
  config.servers = servers;
});

// Family order of the Wm82 gnm2 Gm13/Gm15 query, using short family labels.
function neighborhood(chr: string, labels: string): Track {
  const families = labels.split(' ');
  return {
    name: 'glyma.Wm82.gnm2.' + chr,
    source: 'glycine',
    genus: 'Glycine',
    species: 'max',
    length: 1000,
    families,
    genes: families.map((_, i) => 'glyma.Wm82.gnm2.ann1.' + chr + '.' + i),
  };
}
const gm13 = neighborhood('Gm13', 's r w q x p y n m l k j i h g f e d c b a');
const gm15 = neighborhood('Gm15', 'a b c d e f g h i j k l m n u p q r v s s');
const mirror = { ...gm13, source: 'lis' };

function align(tracks: Track[]) {
  const clustered = getClusteredSelectedMicroTracks.projector(
    true,
    true,
    tracks,
    { linkage: 'average', cthreshold: 30 },
  );
  return getClusteredAndAlignedSelectedMicroTracks.projector(clustered);
}

it('weights a verified neighborhood once in clustering and HMM training in either source order', () => {
  const original = align([gm13, gm15]);
  expect(original.consensuses[0]).toHaveLength(19);
  for (const input of [
    [gm13, gm15, mirror],
    [mirror, gm15, gm13],
  ]) {
    const result = align(input);
    expect(result.consensuses).toEqual(original.consensuses);
    expect(result.tracks).toHaveLength(3);
    for (const track of result.tracks) {
      const expected = original.tracks.find((t) => t.name === track.name);
      expect(track.cluster).toBe(expected.cluster);
      expect(track.alignment).toEqual(expected.alignment);
      expect(track.orientations).toEqual(expected.orientations);
    }
    expect(result.tracks.map((t) => t.source).sort()).toEqual([
      'glycine',
      'glycine',
      'lis',
    ]);
  }
});

it('uses the single-query alignment for two copies even when all families are singletons', () => {
  expect(align([gm13, mirror]).consensuses).toEqual([gm13.families]);
});

it('keeps different and unresolved neighborhoods as independent query inputs', () => {
  for (const change of [
    { source: 'fam3' },
    { source: 'legacy' },
    { name: 'Gm13' },
    { genus: 'different' },
    { species: 'different' },
    { genes: gm13.genes.map((g) => g.replace('ann1', 'ann2')) },
    { genes: gm13.genes.map((g) => g.replace('gnm2', 'gnm3')) },
    { genes: gm13.genes.map((g) => g.split('.').pop()) },
    { genes: [...gm13.genes].reverse() },
    { families: [...gm13.families].reverse() },
  ])
    expect(queryNeighborhoods([gm13, { ...mirror, ...change }])).toHaveLength(
      2,
    );
  const legacy = { ...gm13, source: 'legacy' };
  expect(queryNeighborhoods([legacy, { ...legacy }])).toHaveLength(2);
});
