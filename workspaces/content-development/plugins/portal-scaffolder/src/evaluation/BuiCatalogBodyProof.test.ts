import { repositoryQuery } from './BuiCatalogBodyProof';

it('combines repository scope, domain filters and search without dropping pagination', () => {
  expect(
    repositoryQuery({
      offset: 20,
      pageSize: 10,
      search: 'automation',
      filter: { source: 'github', tag: 'ansible' },
      sort: null,
    }),
  ).toEqual({
    offset: 20,
    limit: 10,
    filter: {
      kind: 'Component',
      'spec.type': 'git-repository',
      'metadata.annotations.ansible.io/scm-provider': 'github',
      'metadata.tags': 'ansible',
    },
    fullTextFilter: { term: 'automation' },
  });
});

it('maps supported sortable columns to catalog fields', () => {
  expect(
    repositoryQuery({
      offset: 0,
      pageSize: 5,
      search: '',
      sort: { column: 'name', direction: 'descending' },
    }).orderFields,
  ).toEqual({ field: 'metadata.name', order: 'desc' });
});

it('ignores removed ownership filters instead of silently restricting results', () => {
  const legacyFilters = {
    owner: 'group:default/automation',
    personal: 'owned',
  };
  expect(
    repositoryQuery({
      offset: 0,
      pageSize: 10,
      search: '',
      sort: null,
      filter: legacyFilters,
    }).filter,
  ).toEqual({
    kind: 'Component',
    'spec.type': 'git-repository',
  });
});

it('clears optional filters and does not invent sorting for unsupported columns', () => {
  const query = repositoryQuery({
    offset: 0,
    pageSize: 5,
    search: '',
    filter: {},
    sort: { column: 'contains', direction: 'ascending' },
  });
  expect(query.filter).toEqual({
    kind: 'Component',
    'spec.type': 'git-repository',
  });
  expect(query).not.toHaveProperty('fullTextFilter');
  expect(query).not.toHaveProperty('orderFields');
});
