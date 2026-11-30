import { Gene } from '@gcv/gene/models';

export type GeneMap = { [name: string]: Gene };

export function genesBySource(genes: Gene[]): Record<string, GeneMap> {
  const sources = Object.create(null);
  for (const gene of genes) {
    const records = (sources[gene.source] ??= Object.create(null));
    records[gene.name] = gene;
  }
  return sources;
}
