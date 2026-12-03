import { InternalAlignment, Scores, Strands } from '../models';
import { computeScore } from './compute-score';

export function computeOrientationPenalties<T>(
  reference: T[],
  sequence: T[],
  alignment: InternalAlignment,
  strands: Strands,
  orientation: 1 | -1,
  scores: Scores,
  omit: Set<T> = new Set(),
): number[] {
  const penalty = scores.match - scores.mismatch;
  return alignment.coordinates.map((coordinate, i) => {
    if (!Number.isInteger(coordinate)) {
      return 0;
    }
    const sequenceStrand = strands.sequence[i];
    const referenceStrand = strands.reference[coordinate];
    if (!sequenceStrand || !referenceStrand) {
      return 0;
    }
    const isMatch =
      computeScore(sequence[i], reference[coordinate], scores, omit) ===
      scores.match;
    if (!isMatch) {
      return 0;
    }
    return sequenceStrand * referenceStrand === orientation ? 0 : penalty;
  });
}
