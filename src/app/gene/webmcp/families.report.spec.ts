import { familiesReport, familySummary } from './families.report';
import { AlignedTrack } from '@gcv/gene/alignment';

function track(
  name: string,
  families: string[],
  species = 'max',
  cluster = 0,
): AlignedTrack {
  return {
    name,
    families,
    genes: families.map((f, i) => `${name}.g${i}`),
    cluster,
    species,
    genus: 'Glycine',
    source: 'lis',
    length: 0,
    alignment: families.map((f, i) => i),
    orientations: families.map(() => 1),
    segments: families.map(() => 0),
    score: 0,
  };
}

// fa: one copy on the query, a tandem pair and a lone copy on the result
// fb: one copy on each track; fs: a singleton; '': an orphan
const query = track('Gm01', ['fa', 'fb', 'fs']);
const result = track('Pv01', ['fa', 'fa', 'fb', '', 'fa'], 'vulgaris');
const colors = { fa: '#7A2719' };
const color = (f: string) => colors[f] ?? null;
const options = {
  omitted: ['fb'],
  color,
  baseForSource: (source: string) =>
    ({ lis: 'legfed_v1_0', glycine: 'legfed_v1_0', lis_fam3: 'Legume.fam3' })[
      source
    ],
};

describe('familiesReport', () => {
  const report = familiesReport(
    [query, result, Object.create(result)],
    [query],
    options,
  );

  it('counts copies per family across tracks and species', () => {
    const fa = report.familyReports.find((r) => r.family === 'fa');
    expect(fa).toEqual({
      family: 'fa',
      familyBase: 'legfed_v1_0',
      genes: 4,
      tracks: 2,
      maxCopiesPerTrack: 3,
      tandemArrays: 1,
      distinctTandemArrays: null,
      recordsBySource: { lis: 4 },
      distinctAnnotatedLoci: null,
      bySpecies: { 'Glycine max': 1, 'Glycine vulgaris': 3 },
      onQueryTrack: true,
      color: '#7A2719',
      deemphasized: false,
    });
  });

  it('keeps source observations, counting only distinct fully resolved tandem runs', () => {
    const chr = 'glyma.Wm82.gnm2.Gm13';
    const t = track(chr, ['F', 'F', 'F']);
    t.genes = [1, 2, 3].map((i) => 'glyma.Wm82.gnm2.ann1.g' + i);
    const mirror = { ...t, source: 'glycine' };
    function count(copy: AlignedTrack, delta = 0) {
      const records = Object.fromEntries(
        [t, copy].flatMap((tr) =>
          tr.genes.map((name, i) => [
            name + ':' + tr.source,
            {
              name,
              family: 'F',
              source: tr.source,
              chromosome: chr,
              fmin: i * 2 + (tr === copy ? delta : 0),
              fmax: i * 2 + 1,
              strand: 1,
            },
          ]),
        ),
      );
      return familiesReport([t, copy], [t], { ...options, records })
        .familyReports[0];
    }
    expect(count(mirror)).toMatchObject({
      tandemArrays: 2,
      distinctTandemArrays: 1,
    });
    expect(
      count({ ...mirror, genes: mirror.genes.map((n) => n + 'b') }),
    ).toMatchObject({ distinctTandemArrays: 2 });
    expect(
      count({
        ...mirror,
        genes: mirror.genes.slice(0, 2),
        families: ['F', 'F'],
      }),
    ).toMatchObject({ distinctTandemArrays: null });
    expect(count(mirror, 1)).toMatchObject({ distinctTandemArrays: null });
  });

  it('orders families by gene count and reports emphasis', () => {
    expect(report.familyReports.map((r) => r.family)).toEqual(['fa', 'fb']);
    expect(report.familyReports[1]).toMatchObject({
      genes: 2,
      tandemArrays: 0,
      color: null,
      deemphasized: true,
    });
  });

  it('separates singletons and orphans, counting a realigned track once', () => {
    expect(report).toMatchObject({
      tracks: 2,
      families: 3,
      singletons: ['fs'],
      orphans: 1,
      species: [
        { species: 'Glycine max', tracks: 1 },
        { species: 'Glycine vulgaris', tracks: 1 },
      ],
    });
  });
});

describe('familySummary', () => {
  it("lists the family's genes on each track that holds it", () => {
    expect(
      familySummary([query, result], [query], options, { family: 'fa' }),
    ).toMatchObject({
      tracks: [
        {
          role: 'query',
          cluster: 0,
          species: 'Glycine max',
          chromosome: 'Gm01',
          source: 'lis',
          genes: ['Gm01.g0'],
        },
        {
          role: 'result',
          cluster: 0,
          species: 'Glycine vulgaris',
          chromosome: 'Pv01',
          source: 'lis',
          genes: ['Pv01.g0', 'Pv01.g1', 'Pv01.g4'],
        },
      ],
    });
  });
});

describe('a federated family summary', () => {
  const lis = track('Gm01', ['F', 'S']);
  const glycine = { ...lis, source: 'glycine', families: ['F', ''] };
  const fam3 = {
    ...track('Gm01', ['F', 'F', 'S'], 'max', 1),
    source: 'lis_fam3',
  };
  const tracks = [lis, glycine, fam3];
  const legacy = { ...lis, source: 'unannotated' };
  const summary = (args = {}) => familySummary(tracks, [lis], options, args);

  it('groups overlapping source records within a base and separates equal IDs across bases', () => {
    expect(summary()).toMatchObject({
      families: 4,
      tracks: 3,
      orphans: 1,
      familyReports: expect.arrayContaining([
        expect.objectContaining({
          family: 'F',
          familyBase: 'legfed_v1_0',
          genes: 2,
          tracks: 2,
          recordsBySource: { lis: 1, glycine: 1 },
          bySpecies: { 'Glycine max': 2 },
          tandemArrays: 0,
          onQueryTrack: true,
        }),
        expect.objectContaining({
          family: 'F',
          familyBase: 'Legume.fam3',
          genes: 2,
          tracks: 1,
          recordsBySource: { lis_fam3: 2 },
          tandemArrays: 1,
          onQueryTrack: false,
        }),
      ]),
      singletons: ['S', 'S'],
      singletonFamilies: expect.arrayContaining([
        { family: 'S', familyBase: 'legfed_v1_0' },
        { family: 'S', familyBase: 'Legume.fam3' },
      ]),
    });
    expect(summary({ maxFamilies: 1 })).toMatchObject({
      omittedFamilyReports: 1,
    });
  });

  it.each(['F', 'S'])(
    'asks for a base or cluster when %s has multiple meanings',
    (family) => {
      expect(() => summary({ family })).toThrow(/Specify familyBase/);
    },
  );

  it('limits totals, member tracks and their summary to the requested base', () => {
    expect(summary({ familyBase: 'Legume.fam3' })).toMatchObject({
      families: 2,
      tracks: 1,
      orphans: 0,
    });
    expect(summary({ family: 'F', familyBase: 'Legume.fam3' })).toMatchObject({
      family: 'F',
      familyBase: 'Legume.fam3',
      tracks: [{ source: 'lis_fam3', genes: ['Gm01.g0', 'Gm01.g1'] }],
      summary: { familyBase: 'Legume.fam3', genes: 2, tracks: 1 },
    });
    expect(summary({ family: 'S', familyBase: 'legfed_v1_0' })).toMatchObject({
      familyBase: 'legfed_v1_0',
      tracks: [{ source: 'lis' }],
      summary: { singleton: true },
    });
    expect(() => summary({ family: 'F', familyBase: 'unknown' })).toThrow(
      /No gene.*F/,
    );
  });

  it('resolves a bare family ID within its cluster and intersects cluster and base filters', () => {
    expect(summary({ family: 'F', cluster: 0 })).toMatchObject({
      familyBase: 'legfed_v1_0',
      tracks: [
        { source: 'lis', role: 'query' },
        { source: 'glycine', role: 'result' },
      ],
      summary: { genes: 2 },
    });
    expect(() =>
      summary({ family: 'F', cluster: 0, familyBase: 'Legume.fam3' }),
    ).toThrow(/cluster 0.*Legume.fam3/);
  });

  it('distinguishes an unspecified base from every named base and groups legacy sources together', () => {
    const mixed = [lis, legacy, { ...legacy, source: 'alsoUnannotated' }];
    expect(
      familySummary(mixed, [], options, { family: 'F', familyBase: null }),
    ).toMatchObject({
      familyBase: null,
      summary: {
        genes: 2,
        recordsBySource: { unannotated: 1, alsoUnannotated: 1 },
      },
    });
    expect(() => familySummary(mixed, [], options, { family: 'F' })).toThrow(
      /null/,
    );
  });
});
