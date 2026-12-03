import { microTrackStrands } from './clustered-and-aligned-micro-tracks.selector';
import { geneID, State } from '@gcv/gene/store/reducers/gene.reducer';
import { Gene, Track } from '@gcv/gene/models';

describe('microTrackStrands', () => {
  const gene = (name: string, strand: number, source = 'lis'): Gene =>
    ({ name, strand, source }) as Gene;
  const query: Track & { cluster: number; alignment: (number | null)[] } = {
    name: 'query',
    genes: ['q1', 'q2', 'q3', 'q4'],
    families: ['F1', 'F2', 'F2', 'F3'],
    source: 'lis',
    cluster: 0,
    alignment: [0, 1, 1.5, 2],
  } as any;
  const result: Track & { cluster: number } = {
    name: 'result',
    genes: ['s1', 's2', 's3'],
    families: ['F1', 'F2', 'F3'],
    source: 'lis',
    cluster: 0,
  } as any;
  const genes = (...g: Gene[]): State =>
    ({
      ids: g.map((x) => geneID(x)),
      entities: Object.fromEntries(g.map((x) => [geneID(x), x])),
      failed: [],
      loaded: [],
      loading: [],
    }) as any;
  const consensuses = [['F1', 'F2', 'F3']];
  const run = (state: State, tracks = [result], queries = [query]) =>
    microTrackStrands(state, tracks, { consensuses, tracks: queries });
  const loaded = genes(
    gene('q1', 1),
    gene('q2', -1),
    gene('q3', -1),
    gene('q4', 1),
    gene('s1', -1),
    gene('s2', 1),
    gene('s3', -1),
  );

  it('returns the strands of each result track gene in track order', () => {
    expect(run(loaded).sequence).toEqual([[-1, 1, -1]]);
  });

  it('indexes the reference strands by consensus position', () => {
    expect(run(loaded).reference).toEqual([[1, -1, 1]]);
  });

  const without = (state: State, name: string, source = 'lis'): State => {
    const id = geneID(name, source);
    const entities = Object.fromEntries(
      Object.entries(state.entities).filter(([key]) => key !== id),
    );
    return genes(...(Object.values(entities) as Gene[]));
  };

  it('waits while a gene of a result track is still being loaded', () => {
    expect(run(without(loaded, 's3'))).toBe(null);
  });

  it('waits while a gene of a query track is still being loaded', () => {
    expect(run(without(loaded, 'q2'))).toBe(null);
  });

  it('treats a gene that failed to load as settled with an unknown strand', () => {
    const state = without(loaded, 's3');
    state.failed = [{ name: 's3', source: 'lis' }];
    expect(run(state).sequence).toEqual([[-1, 1, null]]);
  });

  it('keeps the strands of genes with the same name on different sources apart', () => {
    const other = { ...result, source: 'other', genes: ['s1', 's2'] };
    const state = genes(
      ...Object.values(loaded.entities),
      gene('s1', 1, 'other'),
      gene('s2', -1, 'other'),
    );
    expect(run(state, [result, other]).sequence).toEqual([
      [-1, 1, -1],
      [1, -1],
    ]);
  });

  it('reports a consensus position as unknown when query tracks disagree', () => {
    const other = { ...query, genes: ['o1', 'o2'], alignment: [0, 1] };
    const state = genes(
      ...Object.values(loaded.entities),
      gene('o1', 1),
      gene('o2', 1),
    );
    expect(run(state, [result], [query, other]).reference).toEqual([
      [1, null, 1],
    ]);
  });
});
