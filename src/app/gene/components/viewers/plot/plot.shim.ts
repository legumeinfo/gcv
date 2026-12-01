import { Gene, Plot } from '@gcv/gene/models';

import { genesBySource } from '@gcv/gene/models/shims';

export function plotShim(plot: Plot, genes: Gene[]) {
  const sources = genesBySource(genes);
  const sequenceGenes = sources[plot.sequence.source] ?? {};
  const referenceGenes = sources[plot.reference.source] ?? {};
  // make plot
  const shimPlot = {
    reference_name: plot.reference.name,
    chromosome_name: plot.sequence.name,
    genes: [],
  };
  // make plot genes
  const xCoordinates = plot.pairs.every(({ i, j }) => {
    return plot.sequence.genes[j] in sequenceGenes;
  });
  const yCoordinates = plot.pairs.every(({ i, j }) => {
    return plot.reference.genes[i] in referenceGenes;
  });
  const geneToPoint = (g) => (g.fmin + g.fmax) / 2;
  plot.pairs.forEach(({ i, j }) => {
    const gene = {
      name: plot.reference.genes[i],
      source: plot.reference.source,
      sequenceGene: plot.sequence.genes[j],
      sequenceSource: plot.sequence.source,
      family: plot.reference.families[i],
      x: xCoordinates ? geneToPoint(sequenceGenes[plot.sequence.genes[j]]) : j,
      y: yCoordinates
        ? geneToPoint(referenceGenes[plot.reference.genes[i]])
        : i,
    };
    shimPlot.genes.push(gene);
  });
  return shimPlot;
}
