import { familyKey } from '@gcv/gene/models/family-scope';
import { familyBase } from '@gcv/core/models/params/source.model';
import { Track } from '@gcv/gene/models';

// convert track and gene data into a visualization friendly format
export function microLegendShim(tracks) {
  const reducer = (accumulator, track) => {
    track.families.forEach((f, i) => {
      if (!(f in accumulator)) {
        accumulator[f] = [];
      }
      const g = track.genes[i];
      accumulator[f].push(g);
    });
    return accumulator;
  };
  const familyMembers = tracks.reduce(reducer, {});
  const orphans = { name: 'Orphans', id: '', genes: [] };
  if ('' in familyMembers) {
    orphans.genes = familyMembers[''];
    delete familyMembers[''];
  }
  const singletonIDs = Object.keys(familyMembers).filter(
    (f) => familyMembers[f].length == 1,
  );
  const singletons = {
    name: 'Singletons',
    id: ['singleton'].concat(singletonIDs).join(','),
    genes: singletonIDs.map((f) => familyMembers[f]),
  };
  const many = Object.keys(familyMembers).filter(
    (f) => familyMembers[f].length > 1,
  );
  const data = many.map((f: string) => {
    return { name: f, id: f, genes: familyMembers[f] };
  });
  return { data, singletons, orphans };
}

export function scopedLegendKeys(tracks: Track[]) {
  const groups = new Map<string | null, Track[]>();
  for (const t of tracks) {
    const base = familyBase(t.source) ?? null;
    if (!groups.has(base)) groups.set(base, []);
    groups.get(base).push(t);
  }
  const keys = [...groups].flatMap(([base, tracks]) => {
    const { data, orphans, singletons } = microLegendShim(tracks);
    const sources = [...new Set(tracks.map((t) => t.source))];
    return [
      { ...singletons, kind: 'singleton' },
      { ...orphans, kind: 'orphan' },
      ...data.map((k) => ({ ...k, kind: 'family' })),
    ].map((key) => ({ ...key, familyBase: base, sources }));
  });
  const counts = new Map<string, number>();
  for (const key of keys) counts.set(key.name, (counts.get(key.name) ?? 0) + 1);
  return keys.map((key) => ({
    ...key,
    highlightId: familyKey(key.familyBase, key.id),
    name:
      counts.get(key.name) > 1
        ? key.name + ' · ' + (key.familyBase ?? 'unspecified')
        : key.name,
  }));
}
