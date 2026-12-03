import { computeOrientationPenalties } from './compute-orientation-penalties';
import { InternalAlignment, Strands } from '../models';

describe('computeOrientationPenalties', () => {
  const reference = ['A', 'B', 'C', 'D', ''];
  const sequence = ['A', 'B', 'X', 'D', 'C', '', 'D'];
  const alignment: InternalAlignment = {
    coordinates: [0, 1, 2, 3, 2, 4, 2.5],
    scores: [10, 10, -1, 10, 10, -1, -1],
  };
  const scores = { match: 10, mismatch: -1, gap: -1 };
  const penalties = (
    referenceStrands: (number | null)[],
    sequenceStrands: (number | null)[],
    orientation: 1 | -1,
    sc = scores,
  ) =>
    computeOrientationPenalties(
      reference,
      sequence,
      alignment,
      { reference: referenceStrands, sequence: sequenceStrands },
      orientation,
      sc,
      new Set(['']),
    );
  const contradicted: Strands = {
    reference: [1, -1, 1, 1, 1],
    sequence: [-1, 1, 1, 1, 1, -1, -1],
  };
  const expected = [11, 11, 0, 0, 0, 0, 0];

  it('penalizes matches whose strands contradict a forward alignment', () => {
    expect(penalties(contradicted.reference, contradicted.sequence, 1)).toEqual(
      expected,
    );
  });

  it('penalizes matches whose strands contradict a reverse alignment', () => {
    expect(
      penalties(
        contradicted.reference,
        contradicted.sequence.map((s) => -s),
        -1,
      ),
    ).toEqual(expected);
  });

  it('does not penalize a match whose strand is unknown', () => {
    expect(
      penalties([null, -1, 1, 0, 1], [-1, null, 1, 1, 1, -1, -1], 1),
    ).toEqual([0, 0, 0, 0, 0, 0, 0]);
  });

  it('scales the penalty with the match and mismatch scores', () => {
    expect(
      penalties(contradicted.reference, contradicted.sequence, 1, {
        match: 5,
        mismatch: 0,
        gap: -1,
      }),
    ).toEqual([5, 5, 0, 0, 0, 0, 0]);
  });
});
