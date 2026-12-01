import { createSelector } from '@ngrx/store';
import { selectSourcesParam } from '../params';
import { selectSearchState } from './search-state.selector';

// The store caches replies for the current query. A source filter can change while
// a request is in flight, so apply the URL's scope when reading the cache.
export const selectResultGenes = createSelector(
  selectSearchState,
  selectSourcesParam,
  (state, sources) => state.genes.filter((g) => sources.includes(g.source)),
);

export const selectResultRegions = createSelector(
  selectSearchState,
  selectSourcesParam,
  (state, sources) => state.regions.filter((r) => sources.includes(r.source)),
);

export const selectFailedSources = createSelector(
  selectSearchState,
  selectSourcesParam,
  (state, sources) =>
    state.failed.map((f) => f.source).filter((id) => sources.includes(id)),
);
