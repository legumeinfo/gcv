import { AppConfig } from '@gcv/core/models';
import { selectRouteParams } from '@gcv/store/selectors/router';
import {
  familyBase,
  familyBaseLabel,
  queryFamilyBases,
} from '@gcv/core/models/params/source.model';
// NgRx
import { createSelector, createSelectorFactory } from '@ngrx/store';
// store
import {
  geneID,
  State as GeneState,
} from '@gcv/gene/store/reducers/gene.reducer';
import { State } from '@gcv/gene/store/reducers/micro-tracks.reducer';
import * as fromParams from '@gcv/gene/store/selectors/params';
import {
  getSelectedGenesLoaded,
  selectGeneState,
} from '@gcv/gene/store/selectors/gene';
import { selectMicroTracksState } from './micro-tracks-state.selector';
import {
  getSelectedMicroTracks,
  getSelectedMicroTracksLoaded,
} from './selected-micro-tracks.selector';
// app
import * as clustering from '@gcv-assets/js/clustering';
import { GCV } from '@gcv-assets/js/gcv';
import {
  arrayFlatten,
  memoizeArray,
  memoizeObject,
  memoizeValue,
} from '@gcv/core/utils';
import {
  ALIGNMENT_ALGORITHM_MAP,
  MICRO_ORDER_ALGORITHM_MAP,
} from '@gcv/gene/algorithms';
import { microRegexpFactory } from '@gcv/gene/algorithms/utils';
import { Track } from '@gcv/gene/models';
import { AlignmentParams, ClusteringParams } from '@gcv/gene/models/params';
import { AlignmentMixin, ClusterMixin } from '@gcv/gene/models/mixins';
import { familyCountMap } from '@gcv/gene/models/shims';

import {
  queryNeighborhoods,
  neighborhoodOrder,
} from '@gcv/gene/models/query-neighborhood';

type MicroTrackStrands = {
  reference: (number | null)[][];
  sequence: (number | null)[][];
};

// clustered

// clusters micro tracks based on their families
// TODO: only cluster when selectedLoaded emits true
export const getClusteredSelectedMicroTracks = createSelectorFactory(
  memoizeArray,
)(
  getSelectedGenesLoaded,
  getSelectedMicroTracksLoaded,
  getSelectedMicroTracks,
  fromParams.getClusteringParams,
  (
    genesLoaded: boolean,
    tracksLoaded: boolean,
    tracks: Track[],
    params: ClusteringParams,
  ): (Track & ClusterMixin)[] => {
    // TODO: should this also check that the selected IDs lists are non-empty?
    if (!genesLoaded || !tracksLoaded) {
      return [];
    }
    const metric = (a: Track, b: Track): number => {
      const f1 = a.families;
      const f2 = b.families;
      const f3 = [...f2].reverse();
      const d1 = GCV.metrics.levenshtein(f1, f2);
      const d2 = GCV.metrics.levenshtein(f1, f3);
      return Math.min(d1, d2);
    };
    const groups = new Map<string | undefined, Track[]>();
    const members = new Map<Track, Track[]>();
    for (const neighborhood of queryNeighborhoods(tracks)) {
      const track = neighborhood[0];
      members.set(track, neighborhood);
      const base = familyBase(track.source);
      if (!groups.has(base)) groups.set(base, []);
      groups.get(base).push(track);
    }
    const baseOrder = [...queryFamilyBases(AppConfig.getServerIDs())];
    const clusters = Array.from(groups.entries())
      .sort(([a], [b]) => baseOrder.indexOf(a) - baseOrder.indexOf(b))
      .flatMap(([base, group]) =>
        clustering.hcluster(
          base ? group.sort(neighborhoodOrder) : group,
          metric,
          params.linkage,
          params.cthreshold,
        ),
      );
    const recurrence = (cluster) => {
      const elements = [];
      if ('left' in cluster && 'right' in cluster) {
        if (cluster['left']['size'] >= cluster['right']['size']) {
          elements.push(...recurrence(cluster['left']));
          elements.push(...recurrence(cluster['right']));
        } else {
          elements.push(...recurrence(cluster['right']));
          elements.push(...recurrence(cluster['left']));
        }
      } else {
        elements.push(cluster['value']);
      }
      return elements;
    };
    const mixin = (i) => {
      return (t) => {
        const t2 = Object.create(t);
        t2.cluster = i;
        return t2;
      };
    };
    const reducer = (accumulator, cluster, i) => {
      const clusterTracks = recurrence(cluster).flatMap((t) =>
        members.get(t).map(mixin(i)),
      );
      accumulator.push(...clusterTracks);
      return accumulator;
    };
    const clusteredTracks = clusters.reduce(reducer, []);
    return clusteredTracks;
  },
);

export const getSelectedMicroTracksForCluster = (id: number) =>
  createSelectorFactory(memoizeArray)(
    getClusteredSelectedMicroTracks,
    (tracks: (Track & ClusterMixin)[]): (Track & ClusterMixin)[] => {
      const filteredTracks = tracks.filter(
        (t: ClusterMixin) => t.cluster === id,
      );
      return filteredTracks;
    },
  );

const selectMixedFamilyBases = createSelector(
  selectRouteParams,
  (matrix) => queryFamilyBases(Object.keys(matrix)).size > 1,
);

// A new set of tracks rebuilds the layout even when its cluster IDs repeat.
export const selectClusterTabs = createSelector(
  getClusteredSelectedMicroTracks,
  selectMixedFamilyBases,
  (tracks, mixed): Map<number, string | undefined> => {
    const tabs = new Map<number, string | undefined>();
    for (const { cluster, source } of tracks) {
      if (!tabs.has(cluster)) {
        tabs.set(
          cluster,
          mixed ? familyBaseLabel(familyBase(source)) : undefined,
        );
      }
    }
    return tabs;
  },
);

// clustered and aligned

// performs a multiple sequence alignment of the selected tracks in each cluster
// and outputs the aligned tracks and their consensus sequence
export const getClusteredAndAlignedSelectedMicroTracks = createSelectorFactory(
  memoizeObject,
)(
  getClusteredSelectedMicroTracks,
  (
    tracks: (Track & ClusterMixin)[],
  ): {
    consensuses: string[][];
    tracks: (Track & ClusterMixin & AlignmentMixin)[];
  } => {
    // group tracks by cluster
    const clusterer = (accumulator, track) => {
      if (!(track.cluster in accumulator)) {
        accumulator[track.cluster] = [];
      }
      accumulator[track.cluster].push(track);
      return accumulator;
    };
    const clusters = tracks.reduce(clusterer, {});
    // multiple align each cluster's tracks
    const aligner = (accumulator, [i, records]) => {
      const neighborhoods = queryNeighborhoods(
        records as (Track & ClusterMixin)[],
      );
      const tracks = neighborhoods.map((group) => group[0]);
      // prepare the data
      const trackFamilies = tracks.map((t) => t.families);
      const l = trackFamilies[0].length;
      const flattenedTracks: string[] = arrayFlatten(trackFamilies);
      //const characters = new Set(flattenedTracks);
      const familyCounts = familyCountMap(flattenedTracks);
      const characters = new Set();
      const omit = new Set();
      Object.entries(familyCounts).forEach(([family, count]) => {
        if (count == 1 || family == '') {
          omit.add(family);
        } else {
          characters.add(family);
        }
      });
      // construct and train the model
      const alignRecords = (alignments) =>
        neighborhoods.flatMap((group, i) =>
          group.map((t) => Object.assign(Object.create(t), alignments[i])),
        );
      // msa via hmm
      if (characters.size > 0 && tracks.length > 1) {
        const hmm = new GCV.graph.MSAHMM(l, characters);
        hmm.train(trackFamilies, { reverse: true, omit });
        // align the tracks
        const alignments = trackFamilies.map((f, i) => {
          return hmm.align(f, { inversions: false });
        });
        // get HMM columns that nothing aligned to
        const columns = [...Array(hmm.numColumns).keys()];
        const alignedColumns = new Set(
          // remove alignments between columns
          alignments
            .map((a) => {
              return a.alignment.filter((c) => Number.isInteger(c));
            })
            .flat(),
        );
        const unalignedColumns = columns.filter((c) => !alignedColumns.has(c));
        if (unalignedColumns.length) {
          // adjust the alignments to remove gaps left by unaligned columns
          alignments.forEach((a) => {
            // adjust the forward segments
            let i = 0;
            let j = 0;
            while (i < a.alignment.length) {
              if (a.orientations[i] == 1) {
                if (
                  j >= unalignedColumns.length ||
                  a.alignment[i] < unalignedColumns[j]
                ) {
                  a.alignment[i] -= j;
                  i += 1;
                } else {
                  j += 1;
                }
              } else {
                i += 1;
              }
            }
            // adjust the reverse segments
            i = a.alignment.length - 1;
            j = 0;
            while (i >= 0) {
              if (a.orientations[i] == -1) {
                if (
                  j >= unalignedColumns.length ||
                  a.alignment[i] < unalignedColumns[j]
                ) {
                  a.alignment[i] -= j;
                  i -= 1;
                } else {
                  j += 1;
                }
              } else {
                i -= 1;
              }
            }
          });
          // remove the unaligned columns from the hmm
          hmm.deleteColumns(unalignedColumns);
        }
        // add the alignments to the tracks
        const alignedTracks = alignRecords(alignments);
        // generate the consensus sequence from the HMM
        accumulator.consensuses[i] = hmm.consensus();
        accumulator.tracks.push(...alignedTracks);
        // edge case where all families are orphans or singletons
      } else {
        const alignments = trackFamilies.map((families) => {
          return {
            alignment: families.map((f, i) => i),
            orientations: Array(families.length).fill(1),
            segments: Array(families.length).fill(0),
            score: 0,
          };
        });
        const alignedTracks = alignRecords(alignments);
        // TODO: is this really the best way to handle 1 track vs poorly
        // clustered tracks
        if (tracks.length == 1) {
          accumulator.consensuses[i] = trackFamilies[0];
        } else {
          accumulator.consensuses[i] = [];
        }
        accumulator.tracks.push(...alignedTracks);
      }
      return accumulator;
    };
    const clusteredAlignments = {
      consensuses: new Array(Object.keys(clusters).length),
      tracks: [],
    };
    Object.entries(clusters).reduce(aligner, clusteredAlignments);
    return clusteredAlignments;
  },
);

export const getSearchMicroTracks = createSelectorFactory(memoizeArray)(
  selectMicroTracksState,
  (state: State): (Track & ClusterMixin)[] => Object.values(state.entities),
);

// only returns the search micro-tracks for the currently selected sources
export const getActiveSearchMicroTracks = createSelectorFactory(memoizeArray)(
  getSearchMicroTracks,
  fromParams.getSourceParams,
  (tracks: (Track & ClusterMixin)[], { sources }): (Track & ClusterMixin)[] => {
    return tracks.filter((t) => sources.indexOf(t.source) != -1);
  },
);

export function microTrackStrands(
  state: GeneState,
  searchTracks: (Track & ClusterMixin)[],
  { consensuses, tracks }: { consensuses: string[][]; tracks: any[] },
): MicroTrackStrands | null {
  const failed = new Set(state.failed.map((id) => geneID(id)));
  const settled = (track: Track): boolean =>
    track.genes.every((name) => {
      const id = geneID(name, track.source);
      return id in state.entities || failed.has(id);
    });
  if (!tracks.every(settled) || !searchTracks.every(settled)) {
    return null;
  }
  const strandOf = (track: Track, name: string): number | null => {
    const id = geneID(name, track.source);
    return id in state.entities ? state.entities[id].strand : null;
  };
  const reference = consensuses.map((consensus, i) => {
    const strands = Array(consensus.length).fill(undefined);
    tracks
      .filter((t) => t.cluster === i)
      .forEach((t) =>
        t.genes.forEach((name, j) => {
          const column = t.alignment[j];
          if (Number.isInteger(column)) {
            const strand = strandOf(t, name);
            strands[column] =
              strands[column] === undefined || strands[column] === strand
                ? strand
                : null;
          }
        }),
      );
    return strands.map((s) => s ?? null);
  });
  const sequence = searchTracks.map((t) =>
    t.genes.map((name) => strandOf(t, name)),
  );
  return { reference, sequence };
}

export const getMicroTrackStrands = createSelectorFactory(memoizeValue)(
  selectGeneState,
  getActiveSearchMicroTracks,
  getClusteredAndAlignedSelectedMicroTracks,
  microTrackStrands,
);

// pairwise aligns each search result track to its cluster's consensus track
export const getClusteredAndAlignedSearchMicroTracks = createSelectorFactory(
  memoizeArray,
)(
  getActiveSearchMicroTracks,
  getClusteredAndAlignedSelectedMicroTracks,
  fromParams.getAlignmentParams,
  getMicroTrackStrands,
  (
    searchTracks: (Track & ClusterMixin)[],
    { consensuses, tracks },
    params: AlignmentParams,
    strands: MicroTrackStrands | null,
  ): (Track & ClusterMixin & AlignmentMixin)[] => {
    // get selected alignment algorithm
    const algorithm = ALIGNMENT_ALGORITHM_MAP[params.algorithm].algorithm;
    // creates an alignment mixin for the given track
    const mixin = (track, alignment) => {
      return Object.assign(Object.create(track), alignment);
    };
    // returns one or more alignments (depending on the alignment algorithm) for
    // the given sequence relative to the given reference
    const aligner = (reference, sequence, strands) => {
      const options = {
        omit: new Set(['']),
        scores: Object.assign({}, params),
        carryover: false,
        ...(strands && { strands }),
      };
      const alignments = algorithm(reference, sequence, options);
      // TODO: combine repeat tracks
      return alignments;
    };
    // aligns each track to its cluster's consensus sequence, creates an
    // alignment mixin for each track's alignments, and return a flattened array
    const reducer = (accumulator, track, i) => {
      const consensus = consensuses[track.cluster];
      const alignments = aligner(
        consensus,
        track.families,
        strands && {
          reference: strands.reference[track.cluster],
          sequence: strands.sequence[i],
        },
      );
      const trackAlignments = alignments
        .map((a) => mixin(track, a))
        .filter((t) => t.score >= params.score);
      accumulator.push(...trackAlignments);
      return accumulator;
    };
    // align the tracks
    const alignedTracks = searchTracks.reduce(reducer, []);
    return alignedTracks;
  },
);

export const getAllClusteredAndAlignedMicroTracks = createSelectorFactory(
  memoizeArray,
)(
  getClusteredAndAlignedSelectedMicroTracks,
  getClusteredAndAlignedSearchMicroTracks,
  fromParams.getMicroFilterParams,
  fromParams.getMicroOrderParams,
  (
    { consensuses, tracks },
    searchTracks,
    { regexp },
    { order },
  ): (Track & ClusterMixin & AlignmentMixin)[] => {
    const orderAlg =
      order in MICRO_ORDER_ALGORITHM_MAP
        ? (MICRO_ORDER_ALGORITHM_MAP[order].algorithm as (
            a: AlignmentMixin & ClusterMixin & Track,
            b: AlignmentMixin & ClusterMixin & Track,
          ) => number)
        : (t1, t2) => 0;
    const trackFilter = microRegexpFactory(regexp).algorithm;
    const sortedTracks = [...tracks].sort(orderAlg);
    const sortedSearchTracks = trackFilter(searchTracks).sort(orderAlg);
    return sortedTracks.concat(sortedSearchTracks);
  },
);

export const getAlignedMicroTrackCluster = (id: number) =>
  createSelectorFactory(memoizeArray)(
    getAllClusteredAndAlignedMicroTracks,
    (tracks) => {
      const cluster = tracks.filter((t: ClusterMixin) => t.cluster === id);
      return cluster;
    },
  );
