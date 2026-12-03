import { Gene } from './gene.model';
import { Plot } from './plot.model';
import { Track } from './track.model';
import { annotatedLocus } from './annotated-locus';

export function plotPositions(
  plot: Plot,
  lookup: (name: string, source: string) => Gene | undefined,
) {
  function axis(track: Track, indices: number[]) {
    const genes = new Map(
      indices.map((i) => [i, lookup(track.genes[i], track.source)]),
    );
    const located =
      indices.length > 0 &&
      [...genes.values()].every(
        (g) => g && Number.isFinite(g.fmin) && Number.isFinite(g.fmax),
      );
    return {
      unit: located ? ('coordinates' as const) : ('indices' as const),
      position: (i: number) => {
        if (!located) return i;
        const gene = genes.get(i);
        return (gene.fmin + gene.fmax) / 2;
      },
    };
  }
  return {
    reference: axis(
      plot.reference,
      plot.pairs.map((p) => p.i),
    ),
    plotted: axis(
      plot.sequence,
      plot.pairs.map((p) => p.j),
    ),
  };
}

// A full-length self plot can reappear under another source's name.
export function plotLocusEvidence(
  { reference: a, sequence: b }: Plot,
  lookup: (name: string, source: string) => Gene | undefined,
) {
  if (
    a.name !== b.name ||
    a.genus !== b.genus ||
    a.species !== b.species ||
    !a.genes.length ||
    a.genes.length !== b.genes.length ||
    !a.genes.every(
      (g, i) => g === b.genes[i] && a.families[i] === b.families[i],
    )
  )
    return undefined;
  if (a.source === b.source) return 'same record';
  if (
    a.genes.every((name) => {
      const locus = annotatedLocus(
        a.genus,
        a.species,
        a.name,
        lookup(name, a.source),
      );
      return (
        locus &&
        locus ===
          annotatedLocus(b.genus, b.species, b.name, lookup(name, b.source))
      );
    })
  )
    return 'matching annotation';
  return undefined;
}
