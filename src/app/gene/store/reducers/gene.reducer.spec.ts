import * as actions from '../actions/gene.actions';
import { reducer } from './gene.reducer';

it('clears the last lookup outcome on retry and distinguishes a missing gene from a failed request', () => {
  const request = { names: ['gene'], source: 'lis' };
  const missing = reducer(
    reducer(undefined, actions.get(request)),
    actions.getFailure({ ...request, notFound: true }),
  );
  expect(missing.failed).toEqual([
    { name: 'gene', source: 'lis', notFound: true },
  ]);
  const retry = reducer(missing, actions.get(request));
  expect(retry.failed).toEqual([]);
  expect(reducer(retry, actions.getFailure(request)).failed).toEqual([
    { name: 'gene', source: 'lis' },
  ]);
});
