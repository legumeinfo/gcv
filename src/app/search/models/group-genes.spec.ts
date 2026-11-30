import { groupGenes } from './group-genes';

it('groups exact names while keeping each selectable source once', () => {
  expect(
    groupGenes([
      { name: 'shared', source: 'lis' },
      { name: 'shared', source: 'glycine' },
      { name: 'shared', source: 'lis' },
      { name: 'other', source: 'lis' },
    ]),
  ).toEqual([
    { name: 'other', sources: ['lis'] },
    { name: 'shared', sources: ['glycine', 'lis'] },
  ]);
});
