import { plotPositions } from '@gcv/gene/models/plot-positions';
import { Gene, Plot } from '@gcv/gene/models';

import { genesBySource } from '@gcv/gene/models/shims';

export function plotShim(plot: Plot, genes: Gene[]) {
  const sources = genesBySource(genes);
  const axes = plotPositions(plot, (name, source) => sources[source]?.[name]);
  const label = (t, unit) =>
    t.name +
    ' · ' +
    t.source +
    ' (' +
    (unit === 'coordinates' ? 'bp' : 'gene index') +
    ')';
  const shimPlot = {
    reference_name: label(plot.reference, axes.reference.unit),
    chromosome_name: label(plot.sequence, axes.plotted.unit),
    genes: [],
  };
  plot.pairs.forEach(({ i, j }) => {
    const gene = {
      name: plot.reference.genes[i],
      source: plot.reference.source,
      sequenceGene: plot.sequence.genes[j],
      sequenceSource: plot.sequence.source,
      family: plot.reference.families[i],
      x: axes.plotted.position(j),
      y: axes.reference.position(i),
    };
    shimPlot.genes.push(gene);
  });
  return shimPlot;
}
