export class Strands {
  reference: (number | null)[];
  sequence: (number | null)[];
}

export class InternalAlignment {
  coordinates: (number | null)[];
  scores: (number | null)[];
  orientationPenalties?: number[];
}

export class MergedInternalAlignment {
  coordinates: (number | null)[];
  orientations: (null | 1 | -1)[];
  segments: (number | null)[];
  scores: (number | null)[];
  maxScore?: number;
}
