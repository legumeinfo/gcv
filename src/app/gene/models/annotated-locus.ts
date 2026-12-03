import { lisAssembly } from './assembly';

type Locus = {
  name: string;
  fmin?: number;
  fmax?: number;
  strand?: number;
  chromosome?: string;
};

export function annotatedLocus(
  genus: string,
  species: string,
  chromosome: string,
  g?: Locus,
): string | undefined {
  const assembly = lisAssembly(chromosome);
  if (
    !genus ||
    !species ||
    !assembly ||
    !g ||
    !g.name.startsWith(assembly + '.') ||
    !/^[^.]+\.[^.]+\.gnm\d+\.ann\d+\..+$/.test(g.name) ||
    (g.chromosome !== undefined && g.chromosome !== chromosome) ||
    !Number.isFinite(g.fmin) ||
    !Number.isFinite(g.fmax) ||
    g.fmax < g.fmin ||
    (g.strand !== -1 && g.strand !== 1)
  )
    return undefined;
  return JSON.stringify([
    genus,
    species,
    chromosome,
    g.name,
    g.fmin,
    g.fmax,
    g.strand,
  ]);
}
