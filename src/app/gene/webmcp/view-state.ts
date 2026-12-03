import {
  comparisonSources,
  sourceCoverage,
} from '@gcv/core/models/params/source.model';
// What an agent needs to know about the gene view: which query genes loaded,
// how they clustered, which searches finished, and whether the view has
// settled, i.e. every request the current URL implies has succeeded or failed.
import { Store, createSelector } from '@ngrx/store';
import { Observable, firstValueFrom } from 'rxjs';
import { debounceTime, map } from 'rxjs/operators';
// store
import * as fromRoot from '@gcv/store/reducers';
import { geneFeatureKey } from '@gcv/gene/store/reducers';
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
import { waitFor } from '@gcv/core/webmcp/webmcp';
import { AlignedTrack } from '@gcv/gene/alignment';
import { Gene } from '@gcv/gene/models';
import { queryNeighborhoods } from '@gcv/gene/models/query-neighborhood';
import { Params, SourceParams } from '@gcv/gene/models/params';

export type LoadStatus = 'loaded' | 'failed' | 'loading' | 'pending';

export type ViewStatus =
  'empty' | 'loading' | 'ready' | 'partial' | 'unsearched' | 'error';

type LoadStates<T> = readonly [T[], T[], T[]]; // [loading, loaded, failed]

export type GeneViewInputs = {
  requestedSources?: string[];
  selectedGeneIDs: GeneID[];
  geneLoadStates: LoadStates<GeneID>;
  chromosomeIDs: TrackID[];
  chromosomeLoadStates: LoadStates<TrackID>;
  query: { consensuses: string[][]; tracks: AlignedTrack[] };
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
  ): GeneViewInputs => ({
    requestedSources,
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

const done = (status: LoadStatus) => status === 'loaded' || status === 'failed';

export function summarizeGeneView(inputs: GeneViewInputs): GeneViewSummary {
  const { selectedGeneIDs, query, tracks, params } = inputs;
  const issues: string[] = [];
  const geneStatus = statusFactory(inputs.geneLoadStates, geneID);
  const queryGenes = selectedGeneIDs.map(({ name, source }) => ({
    name,
    source,
    status: geneStatus(geneID(name, source)),
  }));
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
    (queryLoaded && (clusters.length === 0 || searchesDone));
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

// A source can be absent from a run because no search for it completed.
export function searchCoverage(
  view: GeneViewSummary & { timedOut?: boolean },
  cluster?: number,
) {
  return {
    requestedSources: view.requestedSources,
    status: view.status,
    issues: view.issues,
    timedOut: view.timedOut ?? false,
    clusters: view.clusters
      .filter((c) => cluster === undefined || cluster === c.cluster)
      .map((c) => ({
        cluster: c.cluster,
        searchStatus:
          view.timedOut && c.searchStatus === 'loading'
            ? 'timedOut'
            : c.searchStatus,
        eligibleSources: c.eligibleSources,
        ineligibleSources: c.ineligibleSources,
        unavailableSources: c.unavailableSources,
        searches: Object.fromEntries(
          Object.entries(c.searches).map(([s, outcome]) => [
            s,
            view.timedOut && !done(outcome) ? 'timedOut' : outcome,
          ]),
        ),
      })),
  };
}

export function fullySearchedSources(view: GeneViewSummary): string[] {
  if (
    view.queryGenes.some((g) => g.status !== 'loaded') ||
    view.chromosomes.some((c) => c.status !== 'loaded')
  )
    return [];
  const sources = new Set(
    view.clusters.flatMap((c) => Object.keys(c.searches)),
  );
  return [...sources].filter((s) =>
    view.clusters
      .filter((c) => c.eligibleSources.includes(s) || s in c.searches)
      .every((c) => c.searches[s] === 'loaded'),
  );
}

// the gene module registers its feature state when it first loads
const selectGeneModuleLoaded = (state: fromRoot.State) =>
  (state as { [geneFeatureKey]?: unknown })[geneFeatureKey] !== undefined;

// Emits the view's summary each time it has been stable for a moment, so a
// burst of store updates (e.g. clearing then re-requesting) reads as one.
export function geneViewSummaries(_store: Store): Observable<GeneViewSummary> {
  return _store
    .select(selectGeneViewInputs)
    .pipe(debounceTime(150), map(summarizeGeneView));
}

export async function currentGeneView(_store: Store): Promise<GeneViewSummary> {
  return summarizeGeneView(
    await firstValueFrom(_store.select(selectGeneViewInputs)),
  );
}

// Waits until the view settles; on timeout, returns the unsettled summary.
export async function waitForSettledGeneView(
  _store: Store,
  options: { signal?: AbortSignal; timeoutMs: number },
): Promise<GeneViewSummary & { timedOut?: true }> {
  const moduleLoaded = await waitFor(
    _store.select(selectGeneModuleLoaded),
    (loaded) => loaded,
    options,
  );
  if (moduleLoaded.timedOut) {
    throw new Error('The gene view did not load');
  }
  const settled = await waitFor(
    geneViewSummaries(_store),
    (s) => s.settled,
    options,
  );
  if (!settled.timedOut) {
    return settled.value;
  }
  return { ...(await currentGeneView(_store)), timedOut: true };
}

// Requests the genes of the given tracks and waits until each has loaded or
// failed; returns the loaded genes keyed by geneID(name, source).
export async function loadGenes(
  _store: Store,
  requests: { names: string[]; source: string }[],
  dispatch: (request: { names: string[]; source: string }) => void,
  options: { signal?: AbortSignal; timeoutMs: number },
): Promise<Map<string, Gene>> {
  requests.forEach(dispatch);
  const ids = new Set(
    requests.flatMap(({ names, source }) =>
      names.map((name) => geneID(name, source)),
    ),
  );
  const selectGeneOutcome = createSelector(
    fromGenes.selectGeneState,
    (state) => {
      const failed = new Set(state.failed.map((id) => geneID(id)));
      const genes = new Map<string, Gene>();
      let pending = 0;
      ids.forEach((id) => {
        const gene = state.entities[id];
        if (gene !== undefined) {
          genes.set(id, gene);
        } else if (!failed.has(id)) {
          pending += 1;
        }
      });
      return { genes, pending };
    },
  );
  const result = await waitFor(
    _store.select(selectGeneOutcome),
    ({ pending }) => pending === 0,
    options,
  );
  if (result.timedOut) {
    return (await firstValueFrom(_store.select(selectGeneOutcome))).genes;
  }
  return result.value.genes;
}
