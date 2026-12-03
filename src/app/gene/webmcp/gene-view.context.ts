// What the gene view's tools share: the dependencies they capture before
// their first await, and reads of the settled view.
import { DOCUMENT, inject } from '@angular/core';
import { createSelector, Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
// store
import * as fromRoot from '@gcv/store/reducers';
import * as geneActions from '@gcv/gene/store/actions/gene.actions';
import { selectGeneState } from '@gcv/gene/store/selectors/gene';
import * as fromMicroTracks from '@gcv/gene/store/selectors/micro-tracks';
// app
import { WebMcpToolError } from '@gcv/core/webmcp/webmcp';
import {
  AlignedTrack,
  ClusterAlignment,
  clusterAlignments,
} from '@gcv/gene/alignment';
import { Gene } from '@gcv/gene/models';
import {
  GeneViewSummary,
  loadGenes,
  waitForSettledGeneView,
} from './view-state';

export const SETTLE_TIMEOUT_MS = 60_000;

// inject() only works before a tool's first await, so tools take everything
// they need up front
export type ViewContext = {
  store: Store<fromRoot.State>;
  document: Document;
  url: () => string;
};

export function viewContext(): ViewContext {
  const document = inject(DOCUMENT);
  return {
    store: inject<Store<fromRoot.State>>(Store),
    document,
    url: () => document.location.href,
  };
}

// waits for the view to settle and fails when it has nothing to report on
export async function settledView(
  { store }: ViewContext,
  signal: AbortSignal,
): Promise<GeneViewSummary> {
  const summary = await waitForSettledGeneView(store, {
    signal,
    timeoutMs: SETTLE_TIMEOUT_MS,
  });
  if (summary.status === 'empty' || summary.clusters.length === 0) {
    throw new WebMcpToolError(
      'The view has no loaded query genes. Call show_gene_contexts with genes from search_genes_and_regions first.' +
        (summary.issues.length > 0
          ? ` Issues: ${summary.issues.join('; ')}`
          : ''),
    );
  }
  return summary;
}

const selectViewTracks = createSelector(
  fromMicroTracks.getClusteredAndAlignedSelectedMicroTracks,
  fromMicroTracks.getAllClusteredAndAlignedMicroTracks,
  (
    query,
    tracks,
  ): {
    consensuses: string[][];
    queryTracks: AlignedTrack[];
    tracks: AlignedTrack[];
  } => ({
    consensuses: query.consensuses,
    queryTracks: query.tracks,
    tracks,
  }),
);

// the query tracks and every aligned track of the view, in the viewer's order
export function viewTracks({ store }: ViewContext) {
  return firstValueFrom(store.select(selectViewTracks));
}

// fails unless the view has the cluster
export function checkCluster(tracks: AlignedTrack[], cluster: number): void {
  if (!tracks.some((t) => t.cluster === cluster)) {
    const ids = Array.from(new Set(tracks.map((t) => t.cluster)));
    throw new WebMcpToolError(
      `No cluster ${cluster}; the view has clusters ${ids.join(', ')}.`,
    );
  }
}

// Requests the genes and waits until each has loaded or failed; returns the
// loaded genes keyed by geneID(name, source).
export function viewGenes(
  { store }: ViewContext,
  requests: { names: string[]; source: string }[],
  signal: AbortSignal,
): Promise<Map<string, Gene>> {
  return loadGenes(
    store,
    requests,
    (request) => store.dispatch(geneActions.get(request)),
    { signal, timeoutMs: SETTLE_TIMEOUT_MS },
  );
}

// the aligned tracks of the view, in the viewer's order, with gene positions
export async function alignments(
  context: ViewContext,
  signal: AbortSignal,
  cluster?: number,
): Promise<ClusterAlignment[]> {
  // The gene effect loads strand inputs for every active cluster. Read the
  // alignments and their gene records from the same settled store revision.
  const state = await firstValueFrom(context.store);
  signal.throwIfAborted();
  if (fromMicroTracks.getMicroTrackStrands(state) === null) {
    throw new WebMcpToolError(
      'Gene strand records are still loading. Wait for get_view_status to settle, then request the alignment again.',
    );
  }
  const { consensuses, queryTracks, tracks: all } = selectViewTracks(state);
  let tracks = all;
  if (cluster !== undefined) {
    checkCluster(tracks, cluster);
    tracks = tracks.filter((t) => t.cluster === cluster);
  }
  const genes = new Map(Object.entries(selectGeneState(state).entities));
  return clusterAlignments(consensuses, tracks, new Set(queryTracks), genes);
}
