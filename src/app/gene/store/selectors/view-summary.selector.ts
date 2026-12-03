import { selectRouteParams } from '@gcv/store/selectors/router';
import { AppConfig } from '@gcv/core/models';
import {
  comparisonSources,
  sourceCoverage,
} from '@gcv/core/models/params/source.model';
import { createSelector } from '@ngrx/store';
// store
import { GeneID, geneID } from '@gcv/gene/store/reducers/gene.reducer';
import {
  microTrackID,
  partialMicroTrackID,
} from '@gcv/gene/store/reducers/micro-tracks.reducer';
import * as fromChromosome from '@gcv/gene/store/selectors/chromosome';
import * as fromGenes from '@gcv/gene/store/selectors/gene';
import * as fromMicroTracks from '@gcv/gene/store/selectors/micro-tracks';
import * as fromParams from '@gcv/gene/store/selectors/params';
import { TrackID, trackID } from '@gcv/gene/store/utils';
import {
  selectChromosomeLoadStates,
  selectGeneLoadStates,
  selectMicroTrackLoadStates,
} from '@gcv/gene/services/process.selectors';
// app
import { AlignedTrack } from '@gcv/gene/alignment';
import { queryNeighborhoods } from '@gcv/gene/models/query-neighborhood';
import { Params, SourceParams } from '@gcv/gene/models/params';

export type LoadStatus =
  'loaded' | 'failed' | 'loading' | 'pending' | 'unavailable';

export type ViewStatus =
  'empty' | 'loading' | 'ready' | 'partial' | 'unsearched' | 'error';

type LoadStates<T> = readonly [T[], T[], T[]]; // [loading, loaded, failed]

export type GeneViewInputs = {
  requestedSources?: string[];
  selectedGeneIDs: GeneID[];
  unavailableQueryGenes?: GeneID[];
  geneLoadStates: LoadStates<GeneID>;
  chromosomeIDs: TrackID[];
  chromosomeLoadStates: LoadStates<TrackID>;
  query: { consensuses: string[][]; tracks: AlignedTrack[] };
  alignmentReady: boolean;
  tracks: AlignedTrack[];
  microTrackLoadStates: LoadStates<{ cluster: number; source: string }>;
  params: Params;
};

export type GeneViewSummary = {
  status: ViewStatus;
  settled: boolean;
  queryGenes: { name: string; source: string; status: LoadStatus }[];
  chromosomes: (TrackID & { status: LoadStatus })[];
  requestedSources: string[];
  clusters: {
    cluster: number;
    consensusLength: number;
    selectedQueryRecords: number;
    distinctQueryNeighborhoods: number;
    queryTracks: {
      source: string;
      genus: string;
      species: string;
      chromosome: string;
      firstGene: string;
      lastGene: string;
      genes: number;
    }[];
    searchStatus: 'unsearched' | 'loading' | 'complete' | 'partial' | 'failed';
    searches: Record<string, LoadStatus>;
    unavailableSources: string[];
    eligibleSources: string[];
    ineligibleSources: string[];
    resultTracks: number;
    resultAlignments: number;
  }[];
  issues: string[];
  parameters: Params;
};

const selectUnavailableQueryGenes = createSelector(
  selectRouteParams,
  (matrix) =>
    Object.keys(matrix)
      .filter((id) => !AppConfig.getServerIDs().includes(id))
      .flatMap((source) =>
        matrix[source].split(',').map((name) => ({ source, name })),
      ),
);

export const selectGeneViewInputs = createSelector(
  fromGenes.getSelectedGeneIDs,
  selectGeneLoadStates,
  fromChromosome.getSelectedChromosomeIDs,
  selectChromosomeLoadStates,
  fromMicroTracks.getClusteredAndAlignedSelectedMicroTracks,
  fromMicroTracks.getAllClusteredAndAlignedMicroTracks,
  selectMicroTrackLoadStates,
  fromParams.getParams,
  fromParams.selectRequestedSources,
  selectUnavailableQueryGenes,
  fromMicroTracks.getMicroTrackStrands,
  (
    selectedGeneIDs,
    geneLoadStates,
    chromosomeIDs,
    chromosomeLoadStates,
    query,
    tracks,
    microTrackLoadStates,
    params,
    requestedSources,
    unavailableQueryGenes,
    strands,
  ): GeneViewInputs => ({
    requestedSources,
    unavailableQueryGenes,
    alignmentReady: strands !== null,
    selectedGeneIDs,
    geneLoadStates,
    chromosomeIDs,
    chromosomeLoadStates,
    query,
    tracks,
    microTrackLoadStates,
    params,
  }),
);

function statusFactory<T>(
  [loading, loaded, failed]: LoadStates<T>,
  toID: (id: T) => string,
): (id: string) => LoadStatus {
  const sets = {
    loading: new Set(loading.map(toID)),
    loaded: new Set(loaded.map(toID)),
    failed: new Set(failed.map(toID)),
  };
  return (id) => {
    if (sets.loaded.has(id)) return 'loaded';
    if (sets.failed.has(id)) return 'failed';
    if (sets.loading.has(id)) return 'loading';
    return 'pending';
  };
}

const done = (status: LoadStatus) =>
  status === 'loaded' || status === 'failed' || status === 'unavailable';

export function summarizeGeneView(inputs: GeneViewInputs): GeneViewSummary {
  const { selectedGeneIDs, query, tracks, params } = inputs;
  const issues: string[] = [];
  const geneStatus = statusFactory(inputs.geneLoadStates, geneID);
  const queryGenes = selectedGeneIDs.map(({ name, source }) => ({
    name,
    source,
    status: geneStatus(geneID(name, source)),
  }));
  for (const g of inputs.unavailableQueryGenes ?? []) {
    queryGenes.push({ ...g, status: 'unavailable' });
    issues.push(`Query source ${g.source} is unavailable for gene ${g.name}.`);
  }
  queryGenes
    .filter((g) => g.status === 'failed')
    .forEach((g) =>
      issues.push(`Query gene ${g.name} could not be loaded from ${g.source}`),
    );
  const chromosomeStatus = statusFactory(inputs.chromosomeLoadStates, trackID);
  const chromosomes = inputs.chromosomeIDs.map((id) => ({
    ...id,
    status: chromosomeStatus(trackID(id)),
  }));
  chromosomes
    .filter((c) => c.status === 'failed')
    .forEach((c) =>
      issues.push(`Chromosome ${c.name} could not be loaded from ${c.source}`),
    );
  const queryLoaded =
    queryGenes.every((g) => done(g.status)) &&
    chromosomes.every((c) => done(c.status));
  // clusters exist only once the query genes and chromosomes have loaded
  const sourceStatus = statusFactory(
    inputs.microTrackLoadStates,
    partialMicroTrackID,
  );
  const queryTrackSet = new Set(query.tracks);
  const clusterIDs = Array.from(new Set(query.tracks.map((t) => t.cluster)));
  const clusters = clusterIDs.map((cluster) => {
    const records = query.tracks.filter((t) => t.cluster === cluster);
    const queryTracks = records.map((t) => ({
      source: t.source,
      genus: t.genus,
      species: t.species,
      chromosome: t.name,
      firstGene: t.genes[0],
      lastGene: t.genes[t.genes.length - 1],
      genes: t.genes.length,
    }));
    const searches: Record<string, LoadStatus> = {};
    comparisonSources(
      queryTracks.map((t) => t.source),
      (params as SourceParams).sources,
    ).forEach((source) => {
      searches[source] = sourceStatus(partialMicroTrackID(cluster, source));
      if (searches[source] === 'failed') {
        issues.push(`The ${source} search for cluster ${cluster} failed`);
      }
    });
    const { eligibleSources, unavailableSources, ineligibleSources } =
      sourceCoverage(
        queryTracks.map((t) => t.source),
        inputs.requestedSources ?? (params as SourceParams).sources,
      );
    if (unavailableSources.length)
      issues.push(
        `Cluster ${cluster} could not search unavailable sources: ${unavailableSources.join(', ')}.`,
      );
    const outcomes = Object.values(searches);
    const searchStatus: GeneViewSummary['clusters'][number]['searchStatus'] =
      !outcomes.length
        ? 'unsearched'
        : !outcomes.every(done)
          ? 'loading'
          : outcomes.every((s) => s === 'failed')
            ? 'failed'
            : unavailableSources.length || outcomes.includes('failed')
              ? 'partial'
              : 'complete';
    if (!Object.keys(searches).length)
      issues.push(
        `Cluster ${cluster} was not searched. Eligible sources: ${eligibleSources.join(', ')}.`,
      );
    const results = tracks.filter(
      (t) => t.cluster === cluster && !queryTrackSet.has(t),
    );
    return {
      cluster,
      selectedQueryRecords: records.length,
      distinctQueryNeighborhoods: queryNeighborhoods(records).length,
      consensusLength: (query.consensuses[cluster] ?? []).length,
      queryTracks,
      searchStatus,
      searches,
      eligibleSources,
      unavailableSources,
      ineligibleSources,
      resultTracks: new Set(results.map((t) => microTrackID(t))).size,
      resultAlignments: results.length,
    };
  });
  const searchesDone = clusters.every((c) =>
    Object.values(c.searches).every(done),
  );
  // with no clusters once the query has loaded, there is nothing to search
  const settled =
    queryGenes.length === 0 ||
    (queryLoaded &&
      (clusters.length === 0 || (searchesDone && inputs.alignmentReady)));
  let status: ViewStatus;
  if (queryGenes.length === 0) {
    status = 'empty';
  } else if (!settled) {
    status = 'loading';
  } else if (clusters.length === 0) {
    status = 'error';
  } else if (clusters.every((c) => !Object.keys(c.searches).length)) {
    status = 'unsearched';
  } else {
    status = issues.length > 0 ? 'partial' : 'ready';
  }
  return {
    status,
    settled,
    queryGenes,
    chromosomes,
    requestedSources:
      inputs.requestedSources ?? (params as SourceParams).sources,
    clusters,
    issues,
    parameters: params,
  };
}

export const selectGeneViewSummary = createSelector(
  selectGeneViewInputs,
  summarizeGeneView,
);
