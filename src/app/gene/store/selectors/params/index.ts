// NgRx
import { createSelector, createSelectorFactory } from '@ngrx/store';
// store
import {
  selectQueryParams,
  selectRouteParams,
} from '@gcv/store/selectors/router';
import {
  figureInitialState,
  initialState,
} from '@gcv/gene/store/reducers/params.reducer';
// app
import { parseParams } from '@gcv/core/models/params';
import { memoizeObject, pick } from '@gcv/core/utils';
import {
  FigureParams,
  figureParamMembers,
  figureParamParsers,
  Params,
  paramMembers,
  paramParsers,
  AlignmentParams,
  alignmentParamMembers,
  BlockParams,
  blockParamMembers,
  ClusteringParams,
  clusteringParamMembers,
  MacroFilterParams,
  macroFilterParamMembers,
  MacroOrderParams,
  macroOrderParamMembers,
  MicroFilterParams,
  microFilterParamMembers,
  MicroOrderParams,
  microOrderParamMembers,
  QueryParams,
  queryParamMembers,
  SourceParams,
  sourceParamMembers,
  sourceParamParsers,
} from '@gcv/gene/models/params';

import {
  comparisonSources,
  configuredSources,
} from '@gcv/core/models/params/source.model';
import { AppConfig } from '@gcv/core/models';

export const selectRequestedSources = createSelector(
  selectQueryParams,
  (query) =>
    query.sources === undefined
      ? undefined
      : sourceParamParsers.sources(query.sources),
);

export const getParams = createSelectorFactory(memoizeObject)(
  selectQueryParams,
  selectRouteParams,
  (queryParams, matrix = {}): Params => {
    // assumes params from URL are valid (see QueryParamsGuard)
    const geneParams = pick(paramMembers, queryParams);
    const urlParams = parseParams(geneParams, paramParsers);
    const references = AppConfig.getServerIDs().filter((id) => id in matrix);
    const sources = comparisonSources(
      references,
      urlParams.sources ? configuredSources(urlParams.sources) : undefined,
    );
    return { ...initialState, ...urlParams, sources };
  },
);

// A URL can explicitly request sources incompatible with this query. Compare
// parameter changes with the request so that an unsearched run can settle.
export const selectParameterRequest = createSelector(
  getParams,
  selectRequestedSources,
  (params, requested) => ({ ...params, sources: requested ?? params.sources }),
);

export const getAlignmentParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): AlignmentParams => {
    const alignmentParams = pick(alignmentParamMembers, params);
    return alignmentParams;
  },
);

export const getBlockParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): BlockParams => {
    const blockParams = pick(blockParamMembers, params);
    return blockParams;
  },
);

export const getClusteringParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): ClusteringParams => {
    const clusteringParams = pick(clusteringParamMembers, params);
    return clusteringParams;
  },
);

export const getMacroFilterParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): MacroFilterParams => {
    const macroFilterParams = pick(macroFilterParamMembers, params);
    return macroFilterParams;
  },
);

export const getMacroOrderParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): MacroOrderParams => {
    const macroOrderParams = pick(macroOrderParamMembers, params);
    return macroOrderParams;
  },
);

export const getMicroFilterParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): MicroFilterParams => {
    const microFilterParams = pick(microFilterParamMembers, params);
    return microFilterParams;
  },
);

export const getMicroOrderParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): MicroOrderParams => {
    const microOrderParams = pick(microOrderParamMembers, params);
    return microOrderParams;
  },
);

export const getQueryParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): QueryParams => {
    const queryParams = pick(queryParamMembers, params);
    return queryParams;
  },
);

export const selectQueryNeighborParam = createSelector(
  getQueryParams,
  (params: QueryParams): number => params.neighbors,
);

export const getSourceParams = createSelectorFactory(memoizeObject)(
  getParams,
  (params: Params): SourceParams => {
    const sourceParams = pick(sourceParamMembers, params);
    return sourceParams;
  },
);

export const selectSourcesParam = createSelector(
  getSourceParams,
  (params: SourceParams): string[] => params.sources,
);

// the figure's parameter, apart from the analysis's (getParams), so the
// analysis and the agent tools that change it never see it
export const getFigureParams = createSelectorFactory(memoizeObject)(
  selectQueryParams,
  (queryParams): FigureParams => {
    // assumes params from URL are valid (see QueryParamsGuard)
    const figureParams = pick(figureParamMembers, queryParams);
    const urlParams = parseParams(figureParams, figureParamParsers);
    return Object.assign({}, figureInitialState, urlParams);
  },
);
