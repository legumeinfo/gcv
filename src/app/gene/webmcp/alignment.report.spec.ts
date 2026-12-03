import { Gene } from '@gcv/gene/models';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
import { AlignedTrack, clusterAlignments } from '@gcv/gene/alignment';
import { clusterAlignmentTsv, syntenicCounterparts } from './alignment.report';

function track(
  overrides: Partial<AlignedTrack> & Pick<AlignedTrack, 'name' | 'genes'>,
): AlignedTrack {
  const n = overrides.genes.length;
  return {
    length: 0,
    genus: 'Glycine',
    species: 'max',
    source: 'lis',
    cluster: 0,
    families: Array(n).fill('f'),
    alignment: [...Array(n).keys()],
    orientations: Array(n).fill(1),
    segments: Array(n).fill(0),
    score: 0,
    ...overrides,
  };
}

// consensus f1 f2 f3; the result aligns inverted, with an extra gene that
// doesn't align
const consensus = ['f1', 'f2', 'f3'];
const query = track({
  name: 'Gm01',
  genes: ['q1', 'q2', 'q3'],
  families: ['f1', 'f2', 'f3'],
});
const result = track({
  name: 'Pv01',
  genus: 'Phaseolus',
  species: 'vulgaris',
  genes: ['r1', 'r2', 'rx', 'r3'],
  families: ['f3', 'f2', 'fx', 'f9'],
  alignment: [2, 1, null, 0],
  orientations: [-1, -1, null, -1],
  segments: [0, 0, null, 0],
  score: 30,
});
const genes = new Map<string, Gene>([
  [
    geneID('q2', 'lis'),
    {
      name: 'q2',
      family: 'f2',
      fmin: 100,
      fmax: 200,
      strand: 1,
      chromosome: 'Gm01',
      source: 'lis',
    },
  ],
  [
    geneID('r2', 'lis'),
    {
      name: 'r2',
      family: 'f2',
      fmin: 5000,
      fmax: 5300,
      strand: -1,
      chromosome: 'Pv01',
      source: 'lis',
    },
  ],
]);

describe('clusterAlignmentTsv', () => {
  it('writes a consensus row and a column per consensus position', () => {
    const [cluster] = clusterAlignments(
      [consensus],
      [query, result],
      new Set([query]),
      new Map(),
    );
    const rows = clusterAlignmentTsv(cluster)
      .split('\n')
      .map((r) => r.split('\t'));
    expect(rows[0].slice(-3)).toEqual(['c0', 'c1', 'c2']);
    expect(rows[1].slice(-3)).toEqual(consensus);
    expect(rows[2].slice(-3)).toEqual(['q1', 'q2', 'q3']);
    expect(rows[3].slice(-3)).toEqual(['r3 (-)', 'r2 (-)', 'r1 (-)']);
  });

  it('retains the alignment and identifies incomplete searches in an exported table', () => {
    const [cluster] = clusterAlignments(
      [consensus],
      [query, result],
      new Set([query]),
      new Map(),
    );
    const coverage = { status: 'partial', searches: { lis: 'failed' } };
    const rows = clusterAlignmentTsv(cluster, coverage)
      .split('\n')
      .map((r) => r.split('\t'));
    expect(rows[0][rows[0].length - 1]).toBe('searchCoverage');
    expect(JSON.parse(rows[1][rows[1].length - 1])).toEqual(coverage);
    expect(rows.every((row) => row.length === rows[0].length)).toBe(true);
  });

  it('keeps self-aligned genes when the consensus is empty', () => {
    const [cluster] = clusterAlignments(
      [[]],
      [query],
      new Set([query]),
      new Map(),
    );
    const rows = clusterAlignmentTsv(cluster).split('\n');
    expect(rows[2].split('\t').slice(-3)).toEqual(['q1', 'q2', 'q3']);
  });
});

describe('syntenicCounterparts', () => {
  const clusters = clusterAlignments(
    [consensus],
    [query, result],
    new Set([query]),
    genes,
  );

  it('returns the genes aligned to the same column in other tracks', () => {
    const [occurrence] = syntenicCounterparts(clusters, 'q2');
    expect(occurrence).toMatchObject({
      role: 'query',
      column: 1,
      consensusFamily: 'f2',
    });
    expect(occurrence.counterparts).toEqual([
      expect.objectContaining({
        gene: 'r2',
        species: 'vulgaris',
        sameFamily: true,
        relativeOrientation: 'opposite',
        fmin: 5000,
      }),
    ]);
  });

  it('flags a counterpart from a different family', () => {
    const [occurrence] = syntenicCounterparts(clusters, 'q1');
    expect(occurrence.counterparts[0]).toMatchObject({
      gene: 'r3',
      sameFamily: false,
    });
  });

  it('reports an unaligned gene without counterparts', () => {
    const [occurrence] = syntenicCounterparts(clusters, 'rx');
    expect(occurrence).toMatchObject({ column: null, consensusFamily: null });
    expect(occurrence.counterparts).toEqual([]);
  });

  it('restricts occurrences to the given source', () => {
    expect(syntenicCounterparts(clusters, 'q2', 'other')).toEqual([]);
  });
});

describe('inserted genes', () => {
  // ri sits between consensus columns 0 and 1, as the aligners place it
  const inserted = track({
    name: 'Va01',
    genes: ['v1', 'ri', 'v2'],
    families: ['f1', 'fi', 'f2'],
    alignment: [0, 0.5, 1],
  });
  const clusters = clusterAlignments(
    [consensus],
    [query, inserted],
    new Set([query]),
    new Map(),
  );

  it('writes an inserted gene after the gene it follows in the TSV', () => {
    const row = clusterAlignmentTsv(clusters[0]).split('\n')[3].split('\t');
    expect(row.slice(-3)).toEqual(['v1;+ri', 'v2', '']);
  });

  it('gives an inserted gene no counterparts', () => {
    const [occurrence] = syntenicCounterparts(clusters, 'ri');
    expect(occurrence).toMatchObject({ column: null, insertedAfter: 0 });
    expect(occurrence.counterparts).toEqual([]);
    const [q1] = syntenicCounterparts(clusters, 'q1');
    expect(q1.counterparts.map((c) => c.gene)).toEqual(['v1']);
  });
});

it('identifies a source mirror by its annotated locus and keeps a coordinate conflict unresolved', () => {
  const name = 'glyma.Wm82.gnm2.ann1.Glyma.x';
  const chr = 'glyma.Wm82.gnm2.Gm13';
  const t = track({ name: chr, genes: [name] });
  const mirror = { ...t, source: 'glycine' };
  const records = new Map<string, Gene>(
    [t, mirror].map((tr) => [
      geneID(name, tr.source),
      {
        name,
        source: tr.source,
        chromosome: chr,
        family: 'f',
        fmin: 10,
        fmax: 20,
        strand: 1,
      },
    ]),
  );
  const counterparts = () =>
    syntenicCounterparts(
      clusterAlignments([['f']], [t, mirror], new Set([t, mirror]), records),
      name,
      'lis',
    )[0].counterparts;
  expect(counterparts()[0]).toMatchObject({
    source: 'glycine',
    sameLocusEvidence: 'matching annotation',
  });
  records.get(geneID(name, 'glycine')).strand = -1;
  expect(counterparts()[0].sameLocusEvidence).toBeUndefined();
});
