import {
  getScmRepoUrlForAuth,
  isEntityPublishedToGithub,
  messageFromUnknownError,
  isEntityBuildable,
  normalizePahRegistryUrlForBuild,
} from './helpers';
import type { Entity } from '@backstage/catalog-model';

function definition(provider: string, url: string): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: {
      name: 'ee',
      namespace: 'team-a',
      annotations: {
        'ansible.io/scm-provider': provider,
        'backstage.io/source-location': `url:${url}`,
      },
    },
    spec: { type: 'execution-environment' },
  };
}
describe('saved definition build eligibility', () => {
  it.each([
    [
      'github',
      'https://github.com/acme/repo/tree/main/ee',
      'https://github.com/acme/repo',
    ],
    [
      'gitlab',
      'https://gitlab.example/acme/subgroup/repo/-/tree/main/ee',
      'https://gitlab.example/acme/subgroup/repo',
    ],
  ])(
    'resolves %s repository credentials without losing nested groups',
    (provider, source, expected) => {
      const entity = definition(provider, source);
      expect(isEntityBuildable(entity)).toBe(true);
      expect(getScmRepoUrlForAuth(entity)).toBe(expected);
    },
  );
  it.each([
    ['github', 'https://github.com/acme'],
    ['bitbucket', 'https://bitbucket.org/acme/repo'],
    ['github', 'ftp://github.com/acme/repo'],
    ['github', 'https://user:password@github.com/acme/repo'],
  ])('rejects unsupported or unsafe source %s %s', (provider, source) =>
    expect(isEntityBuildable(definition(provider, source))).toBe(false),
  );
  it('does not offer builds for other catalog types', () => {
    const entity = definition('github', 'https://github.com/acme/repo');
    entity.spec = { type: 'service' };
    expect(isEntityBuildable(entity)).toBe(false);
  });
  it('normalizes PAH registry URLs', () => {
    expect(normalizePahRegistryUrlForBuild(' https://hub.example/// ')).toBe(
      'hub.example',
    );
  });
});

describe('build helpers', () => {
  describe('getScmRepoUrlForAuth', () => {
    it('returns null without source-location or scm-provider', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: { name: 'ee1', annotations: {} },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns GitHub org/repo base URL from tree path', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/acme/widgets/tree/main/ee-dir/',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBe('https://github.com/acme/widgets');
    });

    it('returns GitLab group/project path before tree (legacy path)', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/group/sub/proj/tree/main/subdir/',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBe('https://gitlab.com/group/sub/proj');
    });

    it('returns GitLab repo base for canonical /-/tree/ path', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/group/sub/proj/-/tree/main/subdir/',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBe('https://gitlab.com/group/sub/proj');
    });

    it('returns null for unsupported scm-provider value', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://bitbucket.org/a/b/src/main/',
              'ansible.io/scm-provider': 'bitbucket',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns GitHub repo base from blob path', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/acme/widgets/blob/main/ee.yml',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBe('https://github.com/acme/widgets');
    });

    it('returns GitHub repo base when no tree or blob in path', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/acme/widgets',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBe('https://github.com/acme/widgets');
    });

    it('returns null for GitHub with single path segment', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location': 'url:https://github.com/acme',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns GitLab repo base from canonical /-/blob/ path', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/group/sub/proj/-/blob/main/ee.yml',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBe('https://gitlab.com/group/sub/proj');
    });

    it('returns null for GitLab canonical path with fewer than 2 segments before /-/', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/a/-/tree/main/',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns null for GitLab legacy path with fewer than 2 segments', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/a/tree/main/',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns null for GitHub URL where tree marker appears before owner/repo', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/tree/main/file.yml',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns GitLab repo base when URL has no tree or blob marker', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/group/project',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBe('https://gitlab.com/group/project');
    });

    it('returns null for malformed source-location URL', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location': 'not-a-valid-url',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });

    it('returns null when path has fewer than 2 segments', () => {
      expect(
        getScmRepoUrlForAuth({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location': 'url:https://github.com/',
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBeNull();
    });
  });

  describe('isEntityPublishedToGithub', () => {
    it('returns false without github scm-provider', () => {
      expect(
        isEntityPublishedToGithub({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/g/p/-/tree/main/',
              'ansible.io/scm-provider': 'gitlab',
            },
          },
        } as unknown as Entity),
      ).toBe(false);
    });

    it('returns false when scm-provider is github but source URL cannot be resolved', () => {
      expect(
        isEntityPublishedToGithub({
          metadata: {
            name: 'ee1',
            annotations: {
              'ansible.io/scm-provider': 'github',
            },
          },
        } as unknown as Entity),
      ).toBe(false);
    });

    it('returns true for github with valid source-location', () => {
      expect(
        isEntityPublishedToGithub({
          metadata: {
            name: 'ee1',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/acme/widgets/tree/main/ee-dir/',
              'ansible.io/scm-provider': 'Github',
            },
          },
        } as unknown as Entity),
      ).toBe(true);
    });
  });

  describe('normalizePahRegistryUrlForBuild', () => {
    it('strips https, http, and trailing slashes', () => {
      expect(normalizePahRegistryUrlForBuild('https://hub.example.com/')).toBe(
        'hub.example.com',
      );
      expect(normalizePahRegistryUrlForBuild('http://hub.example.com///')).toBe(
        'hub.example.com',
      );
      expect(normalizePahRegistryUrlForBuild('HTTPS://FOO.BAR/path///')).toBe(
        'FOO.BAR/path',
      );
    });

    it('leaves host-only values unchanged aside from trim', () => {
      expect(normalizePahRegistryUrlForBuild('hub.example.com')).toBe(
        'hub.example.com',
      );
    });

    it('returns empty for whitespace-only input', () => {
      expect(normalizePahRegistryUrlForBuild('   ')).toBe('');
    });
  });

  describe('messageFromUnknownError', () => {
    it('handles Error, string, object, and fallbacks', () => {
      expect(messageFromUnknownError(new Error('x'))).toBe('x');
      expect(messageFromUnknownError('msg')).toBe('msg');
      expect(messageFromUnknownError({ a: 1 })).toBe('{"a":1}');
      const circular: Record<string, unknown> = {};
      circular.self = circular;
      expect(messageFromUnknownError(circular)).toBe(
        'Something went wrong. Try again.',
      );
      expect(messageFromUnknownError(503)).toBe('503');
      expect(messageFromUnknownError(false)).toBe('false');
      expect(messageFromUnknownError(BigInt(1))).toBe('1');
      expect(messageFromUnknownError(Symbol('s'))).toBe('Symbol(s)');
      expect(messageFromUnknownError(Symbol())).toBe('Symbol');
      expect(messageFromUnknownError(() => {})).toBe(
        'Unexpected function thrown as error',
      );
      expect(messageFromUnknownError(undefined)).toBe('Unknown error');
    });
  });
});
