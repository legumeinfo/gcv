import { tracksInFamilyScope } from '@gcv/gene/models/family-scope';
import { scopedLegendKeys } from '@gcv/gene/components/viewers/micro-legend/micro-legend.shim';
import { familyDetailConfigFactory } from '@gcv/gene/components/details/family/family-detail.layout';
import { Plot } from '@gcv/gene/models';
import { AppConfig, Server } from '@gcv/core/models';
import {
  AlignedTrack,
  clusterAlignments,
  sameLocusTracks,
} from '@gcv/gene/alignment';
import { macroCircosShim } from '@gcv/gene/components/viewers/macro-circos/macro-circos.shim';
import { microShim } from '@gcv/gene/components/viewers/micro/micro.shim';
import { plotShim } from '@gcv/gene/components/viewers/plot/plot.shim';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
import { getClusteredSelectedMicroTracks } from '@gcv/gene/store/selectors/micro-tracks/clustered-and-aligned-micro-tracks.selector';
import { getParams } from '@gcv/gene/store/selectors/params';
import { familyBase } from '@gcv/core/models/params/source.model';
import { familiesReport } from '@gcv/gene/webmcp/families.report';
import { figureCluster } from './cluster';
import { figureModel } from './model';

const name = 'glyma.Wm82.gnm2.ann1.Glyma.13G228200';
const tracks: AlignedTrack[] = ['lis', 'glycine'].map((source) => ({
  name: 'Chr1',
  source,
  length: 200,
  genes: [name],
  families: ['F'],
  genus: 'Glycine',
  species: 'max',
  cluster: 0,
  alignment: [0],
  orientations: [1],
  segments: [0],
  score: 20,
}));
const genes = tracks.map((t, i) => ({
  name,
  source: t.source,
  family: 'F',
  chromosome: t.name,
  strand: 1,
  fmin: i ? 100 : 10,
  fmax: i ? 120 : 20,
}));
const config = AppConfig.instance;
const servers = config.servers;
const legend = config.macroLegend;
beforeEach(() => {
  config.servers = ['lis', 'glycine', 'lis_fam3'].map(
    (id) =>
      ({ id, familyBase: id === 'lis_fam3' ? 'fam3' : 'legfed' }) as Server,
  );
  config.macroLegend = { format: '{chromosome}' };
});
afterEach(() => {
  config.servers = servers;
  config.macroLegend = legend;
});

it('uses the coordinates and identifiers of both dot plot axes regardless of response order', () => {
  const plot = new Plot(tracks[0], tracks[1]);
  for (const records of [genes, genes.slice().reverse()]) {
    expect(plotShim(plot, records).genes[0]).toMatchObject({
      x: 110,
      y: 15,
      source: 'lis',
      sequenceSource: 'glycine',
    });
  }
});

it('resolves conflicting chromosome names to separate Circos sectors, highlights and block endpoints', () => {
  const blocks = ['glycine', 'lis_fam3'].map((src) => ({
    reference: 'Chr1',
    referenceSource: 'lis',
    chromosome: 'Chr1',
    chromosomeSource: src,
    chromosomeGenus: 'Glycine',
    chromosomeSpecies: 'max',
    blocks: [{ i: 0, j: 0, orientation: 1, fmin: 100, fmax: 120 }],
  }));
  const { data, highlight } = macroCircosShim(tracks, tracks, blocks, genes);
  expect(data.map((d) => d.chromosome)).toEqual(['Chr1:lis', 'Chr1:glycine']);
  expect(highlight).toEqual([
    { chromosome: 'Chr1:lis', start: 10, stop: 20 },
    { chromosome: 'Chr1:glycine', start: 100, stop: 120 },
  ]);
  expect(data[0].tracks.map((t) => t.chromosome)).toEqual(['Chr1:glycine']);
  expect(data[0].tracks[0].blocks[0]).toMatchObject({
    query_start: 10,
    query_stop: 20,
  });
});

it('limits comparisons and clustering to compatible query annotations', () => {
  const matrix = { lis: name };
  expect(getParams.projector({}, matrix).sources).toEqual(['lis', 'glycine']);
  expect(
    getParams.projector({ sources: 'lis_fam3,retired' }, matrix).sources,
  ).toEqual([]);
  const fam3 = { ...tracks[1], source: 'lis_fam3' };
  const clustered = getClusteredSelectedMicroTracks.projector(
    true,
    true,
    [...tracks, fam3],
    { linkage: 'average', cthreshold: 20 },
  );
  const groups = Object.fromEntries(
    clustered.map((t) => [t.source, t.cluster]),
  );
  expect(groups.lis).toEqual(groups.glycine);
  expect(groups.lis).not.toEqual(groups.lis_fam3);
  expect(figureCluster(name, [tracks[0], { ...fam3, cluster: 1 }])).toBeNull();
  expect(
    figureCluster('lis_fam3@' + name, [tracks[0], { ...fam3, cluster: 1 }]),
  ).toBe(1);
});

it('counts distinct source records and collapses only fully matching annotated loci', () => {
  for (const [records, loci] of [
    [genes, 2],
    [genes.map((g) => ({ ...g, fmin: 10, fmax: 20 })), 1],
    [[], null],
  ] as const) {
    const { familyReports } = familiesReport(tracks, tracks, {
      omitted: [],
      color: () => null,
      baseForSource: familyBase,
      records: Object.fromEntries(records.map((g) => [geneID(g), g])),
    });
    expect(familyReports[0]).toMatchObject({
      genes: 2,
      recordsBySource: { lis: 1, glycine: 1 },
      distinctAnnotatedLoci: loci,
    });
  }
});

it('applies a same-locus merge only to the chromosome pair in its source', () => {
  const ts = [
    ['glycine', 'gnm1.Chr1'],
    ['lis', 'gnm1.Chr1'],
    ['lis', 'gnm2.Chr1'],
  ].map(([source, chr]): AlignedTrack => ({
    ...tracks[0],
    source,
    name: chr,
    genes: ['x', 'y'].map((g) => chr + '.' + g),
    families: ['a', 'b'],
    alignment: [0, 1],
    orientations: [1, 1],
    segments: [0, 0],
  }));
  const gs = ts.flatMap((t) =>
    t.genes.map((name, i) => ({
      name,
      source: t.source,
      family: t.families[i],
      chromosome: t.name,
      strand: 1,
      fmin: i * 100,
      fmax: i * 100 + 10,
    })),
  );
  const [alignment] = clusterAlignments(
    [['a', 'b']],
    ts,
    new Set([ts[0]]),
    new Map(gs.map((g) => [geneID(g), g])),
  );
  const sameLocus = sameLocusTracks([alignment]);
  expect(sameLocus).toHaveLength(1);
  const drawn = microShim(0, [ts[0]], ts, gs, []).data;
  const fig = figureModel({
    drawn,
    alignment,
    sameLocus,
    spec: { merge: 'both' },
  });
  expect(
    fig.manifest.tracks.find((t) => t.mergedWith !== undefined),
  ).toMatchObject({ source: 'lis', mergedWith: 'gnm2.Chr1' });
});

it('keeps legend clicks and detail panels scoped when both family bases reuse an identifier', () => {
  const duplicated = ['lis', 'lis_fam3'].map((source) => ({
    ...tracks[0],
    source,
    families: ['F', 'F'],
    genes: ['x', 'y'],
  }));
  expect(
    tracksInFamilyScope(duplicated, undefined, 'fam3').map((t) => t.source),
  ).toEqual(['lis_fam3']);
  expect(tracksInFamilyScope(duplicated, 'lis', 'fam3')).toEqual([]);
  const keys = scopedLegendKeys(duplicated).filter((k) => k.id === 'F');
  expect(keys.map((k) => k.name)).toEqual(['F · legfed', 'F · fam3']);
  expect(new Set(keys.map((k) => familyDetailConfigFactory(k).id)).size).toBe(
    2,
  );
  expect(keys.map((k) => k.sources)).toEqual([['lis'], ['lis_fam3']]);
});
