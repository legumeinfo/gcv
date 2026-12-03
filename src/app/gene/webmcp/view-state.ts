import { Store, createSelector } from '@ngrx/store';
import { Observable, firstValueFrom } from 'rxjs';
import { debounceTime } from 'rxjs/operators';
import * as fromRoot from '@gcv/store/reducers';
import { geneFeatureKey } from '@gcv/gene/store/reducers';
import { geneID } from '@gcv/gene/store/reducers/gene.reducer';
import * as fromGenes from '@gcv/gene/store/selectors/gene';
import { waitFor } from '@gcv/core/webmcp/webmcp';
import { Gene } from '@gcv/gene/models';
import {
  GeneViewSummary,
  selectGeneViewSummary,
} from '@gcv/gene/store/selectors/view-summary.selector';
export type {
  LoadStatus,
  ViewStatus,
  GeneViewInputs,
  GeneViewSummary,
} from '@gcv/gene/store/selectors/view-summary.selector';
export {
  summarizeGeneView,
  selectGeneViewInputs,
} from '@gcv/gene/store/selectors/view-summary.selector';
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
            view.timedOut && outcome !== 'loaded' && outcome !== 'failed'
              ? 'timedOut'
              : outcome,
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
  return _store.select(selectGeneViewSummary).pipe(debounceTime(150));
}

export async function currentGeneView(_store: Store): Promise<GeneViewSummary> {
  return firstValueFrom(_store.select(selectGeneViewSummary));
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
