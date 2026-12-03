import { PairwiseBlock, PairwiseBlocks } from '@gcv/gene/models';
import { lisAssembly } from '@gcv/gene/models/assembly';

export type BlockSearches = Record<
  string,
  'loaded' | 'failed' | 'pending' | 'timedOut' | 'unavailable'
>;

function groupBy<T>(items: T[], key: (item: T) => string) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const id = key(item);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(item);
  }
  return groups;
}

// Depth is total aligned query span divided by the union of covered query genes.
function depth(blocks: PairwiseBlock[]) {
  let span = 0,
    queryGenesCovered = 0,
    last = -1;
  for (const { i, j } of [...blocks].sort((a, b) => a.i - b.i)) {
    span += j - i + 1;
    queryGenesCovered += Math.max(0, j - Math.max(i - 1, last));
    last = Math.max(last, j);
  }
  return {
    queryGenesCovered,
    meanDepth: queryGenesCovered
      ? Math.round((100 * span) / queryGenesCovered) / 100
      : 0,
  };
}

function blockSignature(blocks: PairwiseBlock[]) {
  return JSON.stringify(
    blocks
      .map((b) => JSON.stringify([b.i, b.j, b.fmin, b.fmax, b.orientation]))
      .sort(),
  );
}

// Compare the complete block multiset on each shared chromosome. A disagreement
// cannot establish whether the sources found additional copies or called different boundaries.
function reconcile(rows: PairwiseBlocks[]): PairwiseBlock[] | undefined {
  const blocks: PairwiseBlock[] = [];
  for (const targets of groupBy(rows, (p) => p.chromosome).values()) {
    const versions = [
      ...groupBy(targets, (p) => p.chromosomeSource).values(),
    ].map((records) => records.flatMap((p) => p.blocks));
    if (versions.length > 1 && new Set(versions.map(blockSignature)).size > 1)
      return undefined;
    blocks.push(...versions[0]);
  }
  return blocks;
}

export function macroDepth(rows: PairwiseBlocks[], searches: BlockSearches) {
  const complete =
    Object.values(searches).length > 0 &&
    Object.values(searches).every((s) => s === 'loaded');
  const summary = (records: PairwiseBlocks[]) => ({
    genus: records[0].chromosomeGenus,
    species: records[0].chromosomeSpecies,
    targets: records.length,
    blocks: records.reduce((sum, p) => sum + p.blocks.length, 0),
  });
  const bySpecies = [
    ...groupBy(rows, (p) =>
      JSON.stringify([p.chromosomeGenus, p.chromosomeSpecies]),
    ).values(),
  ].map((records) => {
    const assemblies = [
      ...groupBy(records, (p) => lisAssembly(p.chromosome) ?? '').entries(),
    ].map(([assembly, targets]) => {
      const bySource = [
        ...groupBy(targets, (p) => p.chromosomeSource).entries(),
      ].map(([source, rs]) => {
        const measured = depth(rs.flatMap((p) => p.blocks));
        return {
          source,
          assembly: assembly || null,
          ...summary(rs),
          ...measured,
          meanDepth: searches[source] === 'loaded' ? measured.meanDepth : null,
        };
      });
      const blocks = assembly ? reconcile(targets) : undefined;
      const reason = !complete
        ? 'incomplete search'
        : !assembly
          ? 'unknown assembly'
          : !blocks
            ? 'conflicting blocks'
            : undefined;
      const measured = depth(blocks ?? targets.flatMap((p) => p.blocks));
      return {
        assembly: assembly || null,
        sources: bySource.map((s) => s.source),
        ...summary(targets),
        ...measured,
        meanDepth: reason ? null : measured.meanDepth,
        distinctBlocks: reason ? null : blocks.length,
        ...(reason && { reason }),
        bySource,
      };
    });
    const single = assemblies.length === 1 ? assemblies[0] : undefined;
    return {
      ...summary(records),
      queryGenesCovered:
        single?.queryGenesCovered ??
        depth(records.flatMap((p) => p.blocks)).queryGenesCovered,
      meanDepth: single?.meanDepth ?? null,
      ...(single?.reason || !single
        ? { reason: single?.reason ?? 'multiple assemblies' }
        : {}),
      assemblies,
    };
  });
  return {
    bySource: bySpecies.flatMap((s) => s.assemblies.flatMap((a) => a.bySource)),
    byAssembly: bySpecies.flatMap((s) =>
      s.assemblies
        .filter((a) => a.assembly !== null)
        .map(({ bySource, ...assembly }) => assembly),
    ),
    bySpecies: bySpecies.map(({ assemblies, ...species }) => species),
  };
}
