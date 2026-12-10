import {
  EEAnyTagFilter,
  normalizeDefinitionFilterValues,
  normalizeDefinitionOwnerValues,
} from './definitionFilters';
import type { Entity } from '@backstage/catalog-model';

it.each([
  [undefined, []],
  [null, []],
  [42, []],
  [{ nested: 'unsafe' }, []],
  ['owner', ['owner']],
  ['', []],
  [
    ['one', { nested: 'unsafe' }, ['nested'], null, 4, 'two', 'one', ''],
    ['one', 'two'],
  ],
])('normalizes query values %j to strings', (value, expected) => {
  expect(normalizeDefinitionFilterValues(value)).toEqual(expected);
});
it('matches any selected tag consistently with the backend and query value', () => {
  const filter = new EEAnyTagFilter(['one', 'two']);
  const entity = (tags?: string[]) =>
    ({ kind: 'Component', metadata: { name: 'ee', tags } }) as Entity;
  expect(filter.getCatalogFilters()).toEqual({
    'metadata.tags': ['one', 'two'],
  });
  expect(filter.toQueryValue()).toEqual(['one', 'two']);
  expect(filter.filterEntity(entity(['one']))).toBe(true);
  expect(filter.filterEntity(entity(['two']))).toBe(true);
  expect(filter.filterEntity(entity(['one', 'two']))).toBe(true);
  expect(filter.filterEntity(entity(['other']))).toBe(false);
  expect(filter.filterEntity(entity())).toBe(false);
  expect(new EEAnyTagFilter([]).filterEntity(entity())).toBe(true);
});

it.each(['Linux', ' LINUX ', 'linux'])(
  'matches normalized catalog tag values: %j',
  value => {
    const filter = new EEAnyTagFilter([value, 'WINDOWS']);
    const entity = (tags?: string[]) =>
      ({ kind: 'Component', metadata: { name: 'ee', tags } }) as Entity;
    expect(filter.filterEntity(entity(['linux']))).toBe(true);
    expect(filter.filterEntity(entity(['Windows']))).toBe(true);
    expect(filter.filterEntity(entity(['other']))).toBe(false);
    expect(filter.filterEntity(entity())).toBe(false);
  },
);

it.each([
  [undefined, []],
  ['group:', []],
  [['group:', 'group:default/', { nested: 'unsafe' }], []],
  ['Team', ['group:default/team']],
  [['group:', 'User:Default/Team', 'user:default/team'], ['user:default/team']],
])(
  'normalizes Owner references %j for controls and filters',
  (value, expected) => {
    expect(normalizeDefinitionOwnerValues(value)).toEqual(expected);
  },
);
