import {
  getEntityEEDefinitionUrl,
  isEntityBuildable,
  savedEeBuildPath,
  toEEDefinitionUrl,
} from './helpers';

describe('execution environment definition URLs', () => {
  it('uses the definition file instead of catalog-info.yaml', () => {
    expect(
      toEEDefinitionUrl(
        'https://git.example/repo/catalog-info.yaml',
        'ee-demo',
      ),
    ).toBe('https://git.example/repo/ee-demo.yml');
  });

  it('uses the source location when no edit URL exists', () => {
    expect(
      getEntityEEDefinitionUrl({
        kind: 'Component',
        metadata: {
          name: 'ee-demo',
          annotations: {
            'backstage.io/source-location':
              'url:https://git.example/repo/catalog-info.yaml',
          },
        },
      } as never),
    ).toBe('https://git.example/repo/ee-demo.yml');
  });
});

describe('saved definition build routing', () => {
  it('links build flow to content development scaffolder', () => {
    expect(savedEeBuildPath('my-ee')).toBe(
      '/self-service/ee/build/default/my-ee',
    );
    expect(savedEeBuildPath('same-name', 'team-a')).toBe(
      '/self-service/ee/build/team-a/same-name',
    );
  });

  it('treats git-backed definitions as buildable', () => {
    expect(
      isEntityBuildable({
        metadata: {
          name: 'ee',
          annotations: {
            'ansible.io/scm-provider': 'github',
            'backstage.io/source-location': 'url:https://github.com/a/b',
          },
        },
      } as never),
    ).toBe(true);
    expect(
      isEntityBuildable({
        metadata: { name: 'ee', annotations: {} },
      } as never),
    ).toBe(false);
  });
});
