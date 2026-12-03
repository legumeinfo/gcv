import { Gene, PairwiseBlocks, Track } from '@gcv/gene/models';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
import { blockEndpointGenes, macroSyntenyReport } from './blocks.report';

const query: Track = {
  name: 'Gm01',
  genus: 'Glycine',
  species: 'max',
  source: 'lis',
  length: 1000,
  genes: ['g0', 'g1', 'g2', 'g3', 'g4', 'g5'],
  families: ['a', 'b', 'c', 'd', 'e', 'f'],
};

function target(
  chromosome: string,
  species: string,
  blocks: { i: number; j: number; metric?: number }[],
): PairwiseBlocks {
  return {
    reference: 'Gm01',
    referenceSource: 'lis',
    chromosome,
    chromosomeSource: 'lis',
    chromosomeGenus: 'Phaseolus',
    chromosomeSpecies: species,
    blocks: blocks.map(({ i, j, metric }) => ({
      orientation: '+',
      i,
      j,
      fmin: i * 10,
      fmax: j * 10,
      ...(metric === undefined ? {} : { optionalMetrics: [metric] }),
    })),
  };
}

const gene = (name: string, fmin: number, fmax: number): [string, Gene] => [
  geneID(name, 'lis'),
  {
    name,
    family: '',
    fmin,
    fmax,
    strand: 1,
    chromosome: 'Gm01',
    source: 'lis',
  },
];

describe('macroSyntenyReport', () => {
  // two vulgaris targets overlap on g2-g3: covered g0-g3 (4), spanned 6
  const blocks = [
    target('Pv01', 'vulgaris', [{ i: 0, j: 3, metric: 0.2 }]),
    target('Pv02', 'vulgaris', [{ i: 2, j: 3 }]),
    target('Pa01', 'acutifolius', [{ i: 4, j: 5 }]),
  ];
  const genes = new Map([gene('g0', 100, 150), gene('g3', 400, 450)]);

  it('summarizes coverage and depth per target species', () => {
    const report = macroSyntenyReport(query, blocks, genes, 10, {
      lis: 'loaded',
    });
    expect(report.summary).toMatchObject({
      targets: 3,
      blocks: 3,
      bySource: [
        {
          genus: 'Phaseolus',
          species: 'vulgaris',
          targets: 2,
          blocks: 2,
          queryGenesCovered: 4,
          meanDepth: 1.5,
        },
        {
          genus: 'Phaseolus',
          species: 'acutifolius',
          targets: 1,
          blocks: 1,
          queryGenesCovered: 2,
          meanDepth: 1,
        },
      ],
    });
  });

  const chr = 'phavu.G19833.gnm2.Pv01';
  const original = target(chr, 'vulgaris', [
    { i: 0, j: 3 },
    { i: 2, j: 3 },
  ]);
  const mirror = {
    ...original,
    chromosomeSource: 'phaseolus',
    blocks: [...original.blocks].reverse(),
  };
  const complete = { lis: 'loaded', phaseolus: 'loaded' } as const;
  it('retains identical spans on distinct target chromosomes when only one chromosome is mirrored', () => {
    const first = target(chr, 'vulgaris', [{ i: 1, j: 3 }]);
    const second = { ...first, chromosome: chr + 'b' };
    const mirroredFirst = { ...first, chromosomeSource: 'phaseolus' };
    for (const rows of [
      [first, second, mirroredFirst],
      [mirroredFirst, second, first],
    ]) {
      const { summary } = macroSyntenyReport(query, rows, genes, 10, complete);
      // Each of g1, g2 and g3 is covered twice in this assembly.
      expect(summary.byAssembly).toMatchObject([
        {
          distinctBlocks: 2,
          queryGenesCovered: 3,
          meanDepth: 2,
        },
      ]);
      expect(summary.bySpecies).toMatchObject([{ meanDepth: 2 }]);
    }
  });
  it('counts mirrored calls once, retains true overlaps within a source and leaves details source-qualified', () => {
    const report = macroSyntenyReport(
      query,
      [original, mirror],
      genes,
      1,
      complete,
    );
    expect(report.summary).toMatchObject({
      targets: 2,
      blocks: 4,
      bySpecies: [{ meanDepth: 1.5 }],
      byAssembly: [
        {
          assembly: 'phavu.G19833.gnm2',
          distinctBlocks: 2,
          queryGenesCovered: 4,
          meanDepth: 1.5,
        },
      ],
      bySource: [
        { source: 'lis', meanDepth: 1.5 },
        { source: 'phaseolus', meanDepth: 1.5 },
      ],
    });
    expect(report.targets).toHaveLength(1);
    expect(report.truncated).toBe(true);
  });

  it.each(['i', 'j', 'orientation', 'fmin', 'fmax', 'multiplicity'])(
    'withholds combined depth for discordant %s',
    (field) => {
      const blocks = mirror.blocks.map((b) => ({ ...b }));
      if (field === 'multiplicity') blocks.push(blocks[0]);
      else
        Object.assign(blocks[0], {
          [field]: field === 'orientation' ? '-' : 1,
        });
      const report = macroSyntenyReport(
        query,
        [original, { ...mirror, blocks }],
        genes,
        10,
        complete,
      );
      expect(report.summary.byAssembly[0]).toMatchObject({
        meanDepth: null,
        reason: 'conflicting blocks',
      });
    },
  );

  it('separates assemblies and reports incomplete or unidentified depth', () => {
    const report = macroSyntenyReport(
      query,
      [original, { ...mirror, chromosome: chr.replace('gnm2', 'gnm1') }],
      genes,
      10,
      complete,
    );
    expect(report.summary.byAssembly.map((a) => a.meanDepth)).toEqual([
      1.5, 1.5,
    ]);
    expect(report.summary.bySpecies[0]).toMatchObject({
      meanDepth: null,
      reason: 'multiple assemblies',
    });
    expect(
      macroSyntenyReport(query, [original], genes, 10, {
        ...complete,
        phaseolus: 'failed',
      }).summary.byAssembly[0],
    ).toMatchObject({ meanDepth: null, reason: 'incomplete search' });
    expect(
      macroSyntenyReport(query, blocks, genes, 10, complete).summary
        .bySpecies[0],
    ).toMatchObject({ meanDepth: null, reason: 'unknown assembly' });
  });

  it('reports block spans on the query and the target', () => {
    const [first] = macroSyntenyReport(query, blocks, genes, 10, {
      lis: 'loaded',
    }).targets;
    expect(first.blocks).toEqual([
      {
        orientation: '+',
        query: {
          startGene: 'g0',
          stopGene: 'g3',
          genes: 4,
          fmin: 100,
          fmax: 450,
        },
        target: { fmin: 0, fmax: 30 },
        jaccardDistance: 0.2,
      },
    ]);
  });

  it('leaves out query coordinates whose genes are not loaded', () => {
    const report = macroSyntenyReport(query, blocks, genes, 10, {
      lis: 'loaded',
    });
    expect(report.targets[2].blocks[0].query.fmin).toBeUndefined();
  });

  it('truncates targets but counts them all', () => {
    const report = macroSyntenyReport(query, blocks, genes, 1, {
      lis: 'loaded',
    });
    expect(report.targets.map((t) => t.chromosome)).toEqual(['Pv01']);
    expect(report.truncated).toBe(true);
    expect(report.summary.targets).toBe(3);
  });
});

describe('blockEndpointGenes', () => {
  it("lists each block's first and last query gene once", () => {
    const blocks = [
      target('Pv01', 'vulgaris', [{ i: 0, j: 3 }]),
      target('Pv02', 'vulgaris', [{ i: 3, j: 5 }]),
    ];
    expect(blockEndpointGenes(query, blocks).sort()).toEqual([
      'g0',
      'g3',
      'g5',
    ]);
  });
});
