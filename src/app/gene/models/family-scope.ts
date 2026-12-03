import { familyBase } from '@gcv/core/models/params/source.model';
import { Track } from './track.model';

export const familyKey = (base: string | null, family: string) =>
  JSON.stringify([base, family]);

export function familyBasesFor(
  family: string,
  tracks: Pick<Track, 'families' | 'source'>[],
) {
  return [
    ...new Set(
      tracks
        .filter((t) => t.families.includes(family))
        .map((t) => familyBase(t.source) ?? null),
    ),
  ];
}
