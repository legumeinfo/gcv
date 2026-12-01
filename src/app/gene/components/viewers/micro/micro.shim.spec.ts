import { microShim } from './micro.shim';

function track(name: string, cluster: number) {
  const genes = [`${name}.g1`, `${name}.g2`];
  return {
    name,
    cluster,
    genes,
    families: ['f1', 'f2'],
    alignment: [0, 1],
    orientations: [1, 1],
    segments: [0, 0],
    genus: 'Glycine',
    species: 'max',
    source: 'lis',
  };
}

describe('microShim', () => {
  // the view's tracks interleave clusters
  const tracks = [
    track('Gm01', 0),
    track('Gm02', 1),
    track('Gm03', 0),
    track('Gm04', 1),
  ];

  it('uses the owning dataset for identically named tracks and genes', () => {
    const lis = track('Gm01', 0);
    const glycine = { ...lis, source: 'glycine' };
    const genes = [glycine, lis].map((t, i) => ({
      name: t.genes[0],
      source: t.source,
      fmin: i + 1,
      fmax: i + 2,
    }));
    const { data } = microShim(0, [], [lis, glycine], genes, []);
    expect(data.map((t) => [t.source, t.genes[0].fmin])).toEqual([
      ['lis', 2],
      ['glycine', 1],
    ]);
  });

  // The viewer reports a clicked track by its index in data; the gene view
  // opens that track's details and dot plots, so the index must name the
  // drawn track in every cluster, not only the first.
  it("returns the cluster's tracks indexed as the drawn tracks", () => {
    const { data, tracks: clusterTracks } = microShim(1, [], tracks, [], []);
    expect(clusterTracks.map((t) => t.name)).toEqual(['Gm02', 'Gm04']);
    data.forEach((drawn, i) => {
      expect(drawn.chromosome_name).toBe(clusterTracks[i].name);
      expect(drawn.genes.map((g) => g.name)).toEqual(clusterTracks[i].genes);
    });
  });
});
