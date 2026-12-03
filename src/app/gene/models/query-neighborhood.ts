import { familyBase } from '@gcv/core/models/params/source.model';
import { lisAssembly } from './assembly';
import { Track } from './track.model';

// Identical family strings alone can describe different loci. Require the
// ordered gene annotations to belong to the chromosome's assembly and release.
function neighborhoodKey(track: Track): string | undefined {
  const base = familyBase(track.source);
  const assembly = lisAssembly(track.name);
  const annotation = /^([^.]+\.[^.]+\.gnm\d+\.ann\d+)\..+$/.exec(
    track.genes[0],
  )?.[1];
  if (
    !base ||
    !track.genus ||
    !track.species ||
    !assembly ||
    !annotation?.startsWith(assembly + '.') ||
    track.genes.length !== track.families.length ||
    !track.genes.every(
      (g) => g.startsWith(annotation + '.') && g.length > annotation.length + 1,
    ) ||
    !track.families.every((f) => typeof f === 'string')
  )
    return undefined;
  return JSON.stringify([
    base,
    track.genus,
    track.species,
    track.name,
    track.length,
    track.genes,
    track.families,
  ]);
}

export function queryNeighborhoods<T extends Track>(tracks: T[]): T[][] {
  const groups = new Map<string | T, T[]>();
  for (const track of tracks) {
    const key = neighborhoodKey(track) ?? track;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(track);
  }
  return [...groups.values()];
}

// Hierarchical clustering breaks ties in input order. Make that order
// independent of which federated source supplied a neighborhood first.
export function neighborhoodOrder(a: Track, b: Track): number {
  const key = (t: Track) =>
    neighborhoodKey(t) ??
    JSON.stringify([t.name, t.genes, t.families, t.source]);
  const left = key(a),
    right = key(b);
  return left < right ? -1 : left > right ? 1 : 0;
}
