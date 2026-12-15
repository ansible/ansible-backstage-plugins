import { isOciRepositoryName, readInventoryNames } from './discovery';

describe('isOciRepositoryName', () => {
  it.each([
    'team/collections/ansible.posix',
    'ansible-ee',
    'team_name/repo.v1',
  ])('accepts valid repository name %s', name => {
    expect(isOciRepositoryName(name)).toBe(true);
  });

  it.each([
    'Team/collection',
    '../collection',
    'team//collection',
    '/collection',
    '',
  ])('rejects invalid repository name %s', name => {
    expect(isOciRepositoryName(name)).toBe(false);
  });

  it('applies repository validation to inventory names', () => {
    expect(
      readInventoryNames(
        { repositories: ['team/nested/collection'] },
        'repositories',
      ),
    ).toEqual(['team/nested/collection']);
    expect(
      readInventoryNames(
        { repositories: ['team//collection'] },
        'repositories',
      ),
    ).toBeUndefined();
  });
});
