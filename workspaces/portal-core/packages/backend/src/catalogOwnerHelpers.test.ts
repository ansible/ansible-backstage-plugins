/**
 * @jest-environment node
 */
const mockGetPipelines = jest.fn();
const mockTriggerPipeline = jest.fn();
const mockDispatchActionsWorkflow = jest.fn();

jest.mock('@ansible/portal-plugin-node', () => {
  const actual = jest.requireActual('@ansible/portal-plugin-node');
  return {
    ...actual,
    GitlabClient: jest.fn().mockImplementation(() => ({
      getPipelines: mockGetPipelines,
      triggerPipeline: mockTriggerPipeline,
    })),
    createGithubClientForWorkflowDispatch: jest.fn(() => ({
      dispatchActionsWorkflow: mockDispatchActionsWorkflow,
    })),
  };
});

import { ANNOTATION_EDIT_URL } from '@backstage/catalog-model';
import { ConfigReader } from '@backstage/config';
import {
  checkRequireUserOrExternalAccess,
  createRequireUserOrExternalAccessMiddleware,
  EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY,
  RequireUserOrExternalAccessDeps,
  getGitHubIntegrationForHost,
  resolveGithubRepoForEeBuild,
  parseEeBuildRequestBody,
  parseGitHubRepoFromSourceUrl,
  assertSafeRepoRelativeEeDir,
  assertSafeEeFileName,
  validateGitHubHost,
  isKnownEeBuildError,
  resolveEntityAndRepo,
  dispatchEeBuild,
  parseGitLabRepoFromSourceUrl,
  resolveGitlabRepoForEeBuild,
  validateGitLabHost,
  dispatchEeBuildGitlab,
  handleEeBuildDispatch,
} from './__testUtils__/catalogOwnerTestSupport';
import type { ResolvedEeEntity } from './__testUtils__/catalogOwnerTestSupport';

describe('helpers', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(console, 'warn').mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  describe('getGitHubIntegrationForHost', () => {
    it('returns empty object when no integrations configured', () => {
      const config = new ConfigReader({});
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({});
    });

    it('returns empty object when integrations array is empty', () => {
      const config = new ConfigReader({ integrations: { github: [] } });
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({});
    });

    it('returns token for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'gh-token' }],
        },
      });
      const result = getGitHubIntegrationForHost(config, 'github.com');
      expect(result).toEqual({ token: 'gh-token', apiBaseUrl: undefined });
    });

    it('returns token and apiBaseUrl for matching host', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.enterprise.com',
              token: 'ghe-token',
              apiBaseUrl: 'https://github.enterprise.com/api/v3/',
            },
          ],
        },
      });
      const result = getGitHubIntegrationForHost(
        config,
        'github.enterprise.com',
      );
      expect(result).toEqual({
        token: 'ghe-token',
        apiBaseUrl: 'https://github.enterprise.com/api/v3',
      });
    });

    it('strips trailing slash from apiBaseUrl', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.com',
              token: 't',
              apiBaseUrl: 'https://api.github.com/',
            },
          ],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'github.com').apiBaseUrl).toBe(
        'https://api.github.com',
      );
    });

    it('defaults host to github.com when not specified in config', () => {
      const config = new ConfigReader({
        integrations: { github: [{ token: 'default-token' }] },
      });
      expect(getGitHubIntegrationForHost(config, 'github.com')).toEqual({
        token: 'default-token',
        apiBaseUrl: undefined,
      });
    });

    it('returns empty object when host does not match', () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'token' }],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'other.com')).toEqual({});
    });

    it('finds correct host among multiple integrations', () => {
      const config = new ConfigReader({
        integrations: {
          github: [
            { host: 'github.com', token: 'public-token' },
            { host: 'ghe.corp.com', token: 'corp-token' },
          ],
        },
      });
      expect(getGitHubIntegrationForHost(config, 'ghe.corp.com')).toEqual({
        token: 'corp-token',
        apiBaseUrl: undefined,
      });
    });
  });

  describe('checkRequireUserOrExternalAccess', () => {
    function createEeAuthDeps(
      overrides: Partial<RequireUserOrExternalAccessDeps> = {},
    ): RequireUserOrExternalAccessDeps {
      return {
        httpAuth: {
          credentials: jest.fn().mockResolvedValue({ $user: true }),
        } as any,
        auth: {
          isPrincipal: jest
            .fn()
            .mockImplementation((_: unknown, type: string) => type === 'user'),
        } as any,
        logger: {
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
          child: jest.fn().mockReturnThis(),
        } as any,
        ...overrides,
      };
    }

    it('returns user credentials when principal is user', async () => {
      const userCreds = { principal: { type: 'user' } };
      const deps = createEeAuthDeps({
        httpAuth: {
          credentials: jest.fn().mockResolvedValue(userCreds),
        } as any,
      });
      const check = checkRequireUserOrExternalAccess(deps);
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as any;
      const out = await check({} as any, res);
      expect(out).toBe(userCreds);
      expect(res.status).not.toHaveBeenCalled();
    });

    it('allows service principal when subject is in allowlist', async () => {
      const svcCreds = { principal: { type: 'service', subject: 'bot-a' } };
      const deps = createEeAuthDeps({
        httpAuth: {
          credentials: jest.fn().mockResolvedValue(svcCreds),
        } as any,
        auth: {
          isPrincipal: jest
            .fn()
            .mockImplementation(
              (_: unknown, type: string) => type === 'service',
            ),
        } as any,
        allowedExternalAccessSubjects: ['bot-a'],
      });
      const check = checkRequireUserOrExternalAccess(deps);
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as any;
      const out = await check({} as any, res);
      expect(out).toBe(svcCreds);
      expect(res.status).not.toHaveBeenCalled();
    });

    it('rejects service principal when subject not in allowlist', async () => {
      const svcCreds = { principal: { type: 'service', subject: 'evil' } };
      const deps = createEeAuthDeps({
        httpAuth: {
          credentials: jest.fn().mockResolvedValue(svcCreds),
        } as any,
        auth: {
          isPrincipal: jest
            .fn()
            .mockImplementation(
              (_: unknown, type: string) => type === 'service',
            ),
        } as any,
        allowedExternalAccessSubjects: ['bot-a'],
      });
      const check = checkRequireUserOrExternalAccess(deps);
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as any;
      const out = await check({} as any, res);
      expect(out).toBeNull();
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it.each([undefined, []])(
      'rejects services with an absent or empty build allowlist: %j',
      async allowedExternalAccessSubjects => {
        const deps = createEeAuthDeps({
          httpAuth: {
            credentials: jest.fn().mockResolvedValue({
              principal: { type: 'service', subject: 'ci-builder' },
            }),
          } as any,
          auth: {
            isPrincipal: jest
              .fn()
              .mockImplementation(
                (_: unknown, type: string) => type === 'service',
              ),
          } as any,
          allowedExternalAccessSubjects,
        });
        const res = {
          status: jest.fn().mockReturnThis(),
          json: jest.fn().mockReturnThis(),
        } as any;
        expect(
          await checkRequireUserOrExternalAccess(deps)({} as any, res),
        ).toBeNull();
        expect(res.status).toHaveBeenCalledWith(403);
      },
    );

    it('sends 401 when credentials fail', async () => {
      const deps = createEeAuthDeps({
        httpAuth: {
          credentials: jest.fn().mockRejectedValue(new Error('no cookie')),
        } as any,
      });
      const check = checkRequireUserOrExternalAccess(deps);
      const res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      } as any;
      const out = await check({} as any, res);
      expect(out).toBeNull();
      expect(res.status).toHaveBeenCalledWith(401);
    });
  });

  describe('createRequireUserOrExternalAccessMiddleware', () => {
    it('sets res.locals and calls next when authenticated', async () => {
      const userCreds = { principal: { type: 'user' } };
      const deps: RequireUserOrExternalAccessDeps = {
        httpAuth: {
          credentials: jest.fn().mockResolvedValue(userCreds),
        } as any,
        auth: {
          isPrincipal: jest
            .fn()
            .mockImplementation((_: unknown, type: string) => type === 'user'),
        } as any,
        logger: {
          info: jest.fn(),
          warn: jest.fn(),
          error: jest.fn(),
          debug: jest.fn(),
          child: jest.fn().mockReturnThis(),
        } as any,
      };
      const middleware = createRequireUserOrExternalAccessMiddleware(deps);
      const next = jest.fn();
      const res: any = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
        locals: {},
      };
      await middleware({} as any, res, next);
      expect(next).toHaveBeenCalled();
      expect(res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY]).toBe(
        userCreds,
      );
    });
  });

  describe('resolveGithubRepoForEeBuild', () => {
    it('resolves owner, repo, ref, eeDir and eeFileName from GitHub blob source-location', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/develop/my-ee/ee1.yml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      expect(resolveGithubRepoForEeBuild(entity)).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'widgets',
        ref: 'develop',
        eeDir: 'my-ee',
        eeFileName: 'ee1.yml',
      });
    });

    it('prefers edit URL over source-location when both exist', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            [ANNOTATION_EDIT_URL]:
              'https://github.com/other/other-repo/blob/main/x.yml',
            'backstage.io/source-location':
              'url:https://github.com/acme/widgets/blob/develop/e.yml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      expect(resolveGithubRepoForEeBuild(entity).owner).toBe('other');
    });

    it('applies git_ref override', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/blob/main/a.yml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      expect(resolveGithubRepoForEeBuild(entity, 'release-1.0').ref).toBe(
        'release-1.0',
      );
    });

    it('sets eeDir to "." when file is at repo root', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/blob/main/ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity);
      expect(result.eeDir).toBe('.');
      expect(result.eeFileName).toBe('ee.yml');
    });

    it('omits eeDir/eeFileName when URL has no file path (tree URL)', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/tree/main/',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity);
      expect(result.eeDir).toBeUndefined();
      expect(result.eeFileName).toBeUndefined();
    });

    it('handles nested directory paths', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'ee1',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/blob/main/envs/prod/ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity);
      expect(result.eeDir).toBe('envs/prod');
      expect(result.eeFileName).toBe('ee.yml');
    });

    it('throws when kind is not Component', () => {
      expect(() =>
        resolveGithubRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Template',
          metadata: { name: 't' },
          spec: { type: 'execution-environment' },
        } as any),
      ).toThrow('Component');
    });

    it('throws when spec.type is not execution-environment', () => {
      expect(() =>
        resolveGithubRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'x',
            annotations: {
              'backstage.io/source-location':
                'url:https://github.com/o/r/blob/main/a.yml',
            },
          },
          spec: { type: 'service' },
        } as any),
      ).toThrow('execution-environment');
    });

    it('throws for non-GitHub source URL', () => {
      expect(() =>
        resolveGithubRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'x',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/group/project/-/blob/main/a.yml',
            },
          },
          spec: { type: 'execution-environment' },
        } as any),
      ).toThrow('GitHub');
    });
  });

  describe('parseGitHubRepoFromSourceUrl', () => {
    it('returns null for empty input', () => {
      expect(parseGitHubRepoFromSourceUrl(undefined)).toBeNull();
      expect(parseGitHubRepoFromSourceUrl('')).toBeNull();
      expect(parseGitHubRepoFromSourceUrl('  ')).toBeNull();
    });

    it('parses blob URL with file path', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/blob/main/ee1/ee.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'main',
        filePath: 'ee1/ee.yml',
      });
    });

    it('parses blob URL with nested directories', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/org/repo/blob/develop/envs/prod/my-ee.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'org',
        repo: 'repo',
        defaultRef: 'develop',
        filePath: 'envs/prod/my-ee.yml',
      });
    });

    it('omits filePath when no segments follow ref', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/org/repo/tree/main/',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'org',
        repo: 'repo',
        defaultRef: 'main',
      });
      expect(result!.filePath).toBeUndefined();
    });

    it('parses owner/repo only URL with default ref', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/org/repo',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'org',
        repo: 'repo',
        defaultRef: 'main',
      });
      expect(result!.filePath).toBeUndefined();
    });

    it('strips url: prefix', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'url:https://github.com/org/repo/blob/main/dir/file.yml',
      );
      expect(result!.filePath).toBe('dir/file.yml');
    });

    it('returns null for non-http(s) protocol', () => {
      expect(parseGitHubRepoFromSourceUrl('ftp://github.com/o/r')).toBeNull();
    });

    it('parses /edit/ URL correctly', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/org/repo/edit/main/ee1/catalog-info.yaml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'org',
        repo: 'repo',
        defaultRef: 'main',
        filePath: 'ee1/catalog-info.yaml',
      });
    });

    it('returns null for completely invalid URL', () => {
      expect(parseGitHubRepoFromSourceUrl('not-a-url-at-all')).toBeNull();
    });

    it('parses multi-segment ref release/2.5', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/blob/release/2.5/ee/file.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'release/2.5',
        filePath: 'ee/file.yml',
      });
    });

    it('treats plain-name segments before file as directories (ambiguous multi-segment ref)', () => {
      // feature/foo/bar is ambiguous: foo, bar have no version markers so
      // the heuristic cannot distinguish them from directory names.
      // Use gitRefOverride to supply the correct ref in these cases.
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/blob/feature/foo/bar/ee.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'feature',
        filePath: 'foo/bar/ee.yml',
      });
    });

    it('preserves single-segment ref with nested path', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/blob/main/ee/file.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'main',
        filePath: 'ee/file.yml',
      });
    });

    it('treats all segments as ref when no file extension found', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/tree/release/2.5',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'release/2.5',
      });
    });

    it('parses tag-like ref with file', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/acme/repo/blob/v1.0.0/dir/file.yaml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'acme',
        repo: 'repo',
        defaultRef: 'v1.0.0',
        filePath: 'dir/file.yaml',
      });
    });

    it('parses multi-segment ref with deeply nested file path', () => {
      const result = parseGitHubRepoFromSourceUrl(
        'https://github.com/org/repo/blob/release/v3/envs/prod/my-ee.yml',
      );
      expect(result).toEqual({
        host: 'github.com',
        owner: 'org',
        repo: 'repo',
        defaultRef: 'release/v3',
        filePath: 'envs/prod/my-ee.yml',
      });
    });
  });

  describe('assertSafeRepoRelativeEeDir', () => {
    it('allows a simple directory', () => {
      expect(() => assertSafeRepoRelativeEeDir('my-ee')).not.toThrow();
    });

    it('allows nested directories', () => {
      expect(() => assertSafeRepoRelativeEeDir('envs/prod')).not.toThrow();
    });

    it('throws for absolute path', () => {
      expect(() => assertSafeRepoRelativeEeDir('/etc/ee')).toThrow(
        'ee_dir must be relative',
      );
    });

    it('throws for path traversal', () => {
      expect(() => assertSafeRepoRelativeEeDir('foo/../bar')).toThrow(
        'path traversal',
      );
    });
  });

  describe('assertSafeEeFileName', () => {
    it('allows a simple file name', () => {
      expect(() => assertSafeEeFileName('ee.yml')).not.toThrow();
    });

    it('throws for path with forward slash', () => {
      expect(() => assertSafeEeFileName('dir/ee.yml')).toThrow(
        'file name without path separators',
      );
    });

    it('throws for path with backslash', () => {
      expect(() => assertSafeEeFileName('dir\\ee.yml')).toThrow(
        'file name without path separators',
      );
    });

    it('throws for dot', () => {
      expect(() => assertSafeEeFileName('.')).toThrow(
        'ee_file_name is invalid',
      );
    });

    it('throws for dotdot', () => {
      expect(() => assertSafeEeFileName('..')).toThrow(
        'ee_file_name is invalid',
      );
    });
  });

  describe('parseEeBuildRequestBody – edge cases', () => {
    const validBase = {
      entityRef: 'component:default/my-ee',
      customRegistryUrl: 'quay.io/org',
      imageName: 'my-ee',
      imageTag: 'latest',
      verifyTls: true,
    };

    it('throws when customRegistryUrl is too long', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          customRegistryUrl: 'a'.repeat(1025),
        }),
      ).toThrow('customRegistryUrl is too long');
    });

    it('throws when imageName is too long', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          imageName: 'a'.repeat(1025),
        }),
      ).toThrow('imageName is too long');
    });

    it('throws when imageTag is too long', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          imageTag: 'a'.repeat(257),
        }),
      ).toThrow('imageTag is too long');
    });

    it('throws when a field contains control characters', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          customRegistryUrl: 'quay.io/\x00evil',
        }),
      ).toThrow('contains invalid characters');
    });

    it('throws when registryType is empty string', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          registryType: '',
        }),
      ).toThrow('registryType must be a non-empty string');
    });

    it('throws when registryType contains control characters', () => {
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'o',
          repo: 'r',
          ...validBase,
          registryType: 'quay\x01',
        }),
      ).toThrow('contains invalid characters');
    });

    it('accepts and trims valid registryType', () => {
      const result = parseEeBuildRequestBody({
        owner: 'o',
        repo: 'r',
        ...validBase,
        registryType: '  quay  ',
      });
      expect(result.registryType).toBe('quay');
    });
  });

  describe('resolveGithubRepoForEeBuild – edge cases', () => {
    it('throws when entity has no source annotation at all', () => {
      expect(() =>
        resolveGithubRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'ee1', annotations: {} },
          spec: { type: 'execution-environment' },
        } as any),
      ).toThrow('missing a Git source annotation');
    });

    it('replaces catalog-info.yaml with entityName.yml', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'cloud-ee',
          annotations: {
            'backstage.io/edit-url':
              'https://github.com/org/repo/edit/main/ee1/catalog-info.yaml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity);
      expect(result.eeDir).toBe('ee1');
      expect(result.eeFileName).toBe('cloud-ee.yml');
    });

    it('sets eeFileName to undefined when catalog-info.yaml and entity name is empty', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: '',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/blob/main/ee1/catalog-info.yaml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity);
      expect(result.eeDir).toBe('ee1');
      expect(result.eeFileName).toBeUndefined();
    });

    it('handles entity with undefined annotations (falls back to empty object)', () => {
      expect(() =>
        resolveGithubRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'ee1' },
          spec: { type: 'execution-environment' },
        } as any),
      ).toThrow('missing a Git source annotation');
    });

    it('handles catalog-info.yaml when entity.metadata.name is undefined', () => {
      const entity = {
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/org/repo/blob/main/ee1/catalog-info.yaml',
          },
        },
        spec: { type: 'execution-environment' },
      };
      const result = resolveGithubRepoForEeBuild(entity as any);
      expect(result.eeDir).toBe('ee1');
      expect(result.eeFileName).toBeUndefined();
    });
  });

  describe('parseEeBuildRequestBody', () => {
    const validBase = {
      entityRef: 'component:default/my-ee',
      customRegistryUrl: 'quay.io/org',
      imageName: 'my-ee',
      imageTag: 'latest',
      verifyTls: true,
    };

    it('accepts entityRef', () => {
      const result = parseEeBuildRequestBody({ ...validBase });
      expect(result.entityRef).toBe('component:default/my-ee');
      expect(result.owner).toBeUndefined();
    });

    it('accepts optional owner, repo, and host overrides', () => {
      const result = parseEeBuildRequestBody({
        ...validBase,
        owner: 'acme',
        repo: 'widgets',
        host: 'ghe.example.com',
      });
      expect(result.entityRef).toBe('component:default/my-ee');
      expect(result.owner).toBe('acme');
      expect(result.repo).toBe('widgets');
      expect(result.host).toBe('ghe.example.com');
    });

    it('omits owner/repo/host when not provided', () => {
      const result = parseEeBuildRequestBody({ ...validBase });
      expect(result.owner).toBeUndefined();
      expect(result.repo).toBeUndefined();
      expect(result.host).toBeUndefined();
    });

    it('throws when entityRef is missing', () => {
      const { entityRef: _, ...noEntityRef } = validBase;
      expect(() => parseEeBuildRequestBody(noEntityRef)).toThrow(
        'entityRef is required',
      );
    });

    it('throws when entityRef is missing even with owner/repo', () => {
      const { entityRef: _, ...noEntityRef } = validBase;
      expect(() =>
        parseEeBuildRequestBody({
          owner: 'acme',
          repo: 'widgets',
          ...noEntityRef,
        }),
      ).toThrow('entityRef is required');
    });

    it('throws when imageTag is missing', () => {
      expect(() =>
        parseEeBuildRequestBody({
          entityRef: 'component:default/my-ee',
          customRegistryUrl: 'quay.io/org',
          imageName: 'img',
          verifyTls: true,
        }),
      ).toThrow('imageTag is required');
    });

    it('throws when verifyTls is missing', () => {
      expect(() =>
        parseEeBuildRequestBody({
          entityRef: 'component:default/my-ee',
          customRegistryUrl: 'quay.io/org',
          imageName: 'img',
          imageTag: 'latest',
        }),
      ).toThrow('verifyTls is required and must be a boolean');
    });

    it('throws when verifyTls is not a boolean', () => {
      expect(() =>
        parseEeBuildRequestBody({
          entityRef: 'component:default/my-ee',
          customRegistryUrl: 'quay.io/org',
          imageName: 'img',
          imageTag: 'latest',
          verifyTls: 'yes',
        }),
      ).toThrow('verifyTls is required and must be a boolean');
    });

    it('throws for non-object body', () => {
      expect(() => parseEeBuildRequestBody(null)).toThrow(
        'Request body must be a JSON object',
      );
    });

    it('trims whitespace from fields', () => {
      const result = parseEeBuildRequestBody({
        owner: '  acme  ',
        repo: '  widgets  ',
        ...validBase,
      });
      expect(result.owner).toBe('acme');
      expect(result.repo).toBe('widgets');
    });
  });

  describe('validateGitHubHost', () => {
    const configWithGithub = new ConfigReader({
      integrations: {
        github: [{ host: 'github.com', token: 'tok' }],
      },
    });

    it('returns undefined for a valid, allowed host', () => {
      expect(
        validateGitHubHost(configWithGithub, 'github.com'),
      ).toBeUndefined();
    });

    it('returns error for an unsafe hostname', () => {
      expect(validateGitHubHost(configWithGithub, '..evil')).toBe(
        'Invalid GitHub host in entity URL',
      );
    });

    it('returns error for a host not in integrations config', () => {
      expect(validateGitHubHost(configWithGithub, 'github.example.com')).toBe(
        "Host 'github.example.com' is not allowed. Configure it under integrations.github.",
      );
    });

    it('returns error for empty string', () => {
      expect(validateGitHubHost(configWithGithub, '')).toBe(
        'Invalid GitHub host in entity URL',
      );
    });
  });

  describe('isKnownEeBuildError', () => {
    it('returns true for messages containing "execution-environment"', () => {
      expect(
        isKnownEeBuildError('Entity must be an execution-environment'),
      ).toBe(true);
    });

    it('returns true for messages containing "GitHub"', () => {
      expect(isKnownEeBuildError('GitHub API returned 403')).toBe(true);
    });

    it('returns true for messages containing "source"', () => {
      expect(isKnownEeBuildError('Missing source annotation')).toBe(true);
    });

    it('returns true for messages containing "Component"', () => {
      expect(isKnownEeBuildError('Component kind not supported')).toBe(true);
    });

    it('returns false for an unrelated error message', () => {
      expect(isKnownEeBuildError('network timeout')).toBe(false);
    });

    it('returns false for an empty string', () => {
      expect(isKnownEeBuildError('')).toBe(false);
    });
  });

  describe('resolveEntityAndRepo', () => {
    const mockAuth = {
      getPluginRequestToken: jest.fn(),
    } as any;
    const mockCatalog = {
      getEntityByRef: jest.fn(),
    } as any;

    function makeRes() {
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      return {
        res: { locals: {}, status, json } as any,
        status,
        json,
      };
    }

    it('returns 500 when credentials are missing from locals', async () => {
      const { res, status, json } = makeRes();
      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/my-ee',
      );
      expect(result).toBeUndefined();
      expect(status).toHaveBeenCalledWith(500);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('missing auth context'),
        }),
      );
    });

    it('returns 404 when entity is not found', async () => {
      const { res, status, json } = makeRes();
      res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY] = { token: 'tok' };
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'cat-tok' });
      mockCatalog.getEntityByRef.mockResolvedValue(undefined);

      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/missing',
      );
      expect(result).toBeUndefined();
      expect(status).toHaveBeenCalledWith(404);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('not found'),
        }),
      );
    });

    it('returns resolved entity on success', async () => {
      const { res } = makeRes();
      res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY] = { token: 'tok' };
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'cat-tok' });
      mockCatalog.getEntityByRef.mockResolvedValue({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://github.com/acme/repo/tree/main/ee',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/my-ee',
      );
      expect(result).toBeDefined();
      expect(result!.provider).toBe('github');
      const ghResult = result as Extract<typeof result, { provider: 'github' }>;
      expect(ghResult.gh.owner).toBe('acme');
      expect(ghResult.gh.repo).toBe('repo');
    });

    it('returns 403 when catalog throws ResponseError 403', async () => {
      const { res, status, json } = makeRes();
      res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY] = { token: 'tok' };
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'cat-tok' });

      const { ResponseError: RE } = require('@backstage/errors');
      const fakeResponse = {
        status: 403,
        statusText: 'Forbidden',
        ok: false,
        headers: { get: () => 'application/json', entries: () => [] },
        text: async () => '{"error":"Forbidden"}',
      };
      const respError = Object.create(RE.prototype);
      Object.assign(respError, new Error('Forbidden'));
      respError.name = 'ResponseError';
      respError.response = fakeResponse;
      respError.body = { error: 'Forbidden' };
      mockCatalog.getEntityByRef.mockRejectedValue(respError);

      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/my-ee',
      );
      expect(result).toBeUndefined();
      expect(status).toHaveBeenCalledWith(403);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('Not allowed'),
        }),
      );
    });

    it('returns 400 when resolveGithubRepoForEeBuild throws', async () => {
      const { res, status, json } = makeRes();
      res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY] = { token: 'tok' };
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'cat-tok' });
      mockCatalog.getEntityByRef.mockResolvedValue({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: { name: 'bad-ee', annotations: {} },
        spec: { type: 'execution-environment' },
      });

      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/bad-ee',
      );
      expect(result).toBeUndefined();
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('source annotation'),
        }),
      );
    });
  });

  describe('dispatchEeBuild', () => {
    const ghConfig = new ConfigReader({
      integrations: {
        github: [
          {
            host: 'github.com',
            token: 'tok',
            apiBaseUrl: 'https://api.github.com',
          },
        ],
      },
    });
    const mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
    const gh = {
      host: 'github.com',
      owner: 'acme',
      repo: 'widgets',
      ref: 'main',
    };
    const parsedBody = {
      customRegistryUrl: 'quay.io/org',
      imageName: 'my-img',
      imageTag: 'latest',
      verifyTls: true,
    };

    function makeRes() {
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      return {
        res: { locals: {}, status, json } as any,
        status,
        json,
      };
    }

    beforeEach(() => {
      mockDispatchActionsWorkflow.mockReset();
    });

    it('sends 202 on successful dispatch', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({
        ok: true,
        status: 200,
        workflowRunId: '123',
        workflowRunUrl: 'https://github.com/acme/widgets/actions/runs/123',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuild({
        response: res,
        logger: mockLogger,
        config: ghConfig,
        gh,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        githubToken: 'gh-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Build started',
          workflow_id: '123',
          workflow_url: 'https://github.com/acme/widgets/actions/runs/123',
        }),
      );
    });

    it('sends 202 without workflow_id when not returned', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({
        ok: true,
        status: 200,
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuild({
        response: res,
        logger: mockLogger,
        config: ghConfig,
        gh,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        githubToken: 'gh-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith({ message: 'Build started' });
    });

    it('sends client error status on 4xx dispatch failure', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        bodyText: '{"message":"Unexpected inputs"}',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuild({
        response: res,
        logger: mockLogger,
        config: ghConfig,
        gh,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        githubToken: 'gh-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(422);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('Unexpected inputs'),
        }),
      );
    });

    it('sends 502 on 5xx dispatch failure', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        bodyText: '',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuild({
        response: res,
        logger: mockLogger,
        config: ghConfig,
        gh,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        githubToken: 'gh-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(502);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('Internal Server Error'),
        }),
      );
    });

    it('passes correct workflow inputs', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({ ok: true, status: 200 });

      const { res } = makeRes();
      await dispatchEeBuild({
        response: res,
        logger: mockLogger,
        config: ghConfig,
        gh,
        eeDir: 'my/ee',
        eeFileName: 'ee.yml',
        githubToken: 'gh-tok',
        parsedBody,
      });

      expect(mockDispatchActionsWorkflow).toHaveBeenCalledWith(
        'acme',
        'widgets',
        'ee-build.yml',
        'main',
        {
          ee_dir: 'my/ee',
          ee_file_name: 'ee.yml',
          ee_registry: 'quay.io/org',
          ee_image_name: 'my-img',
          ee_image_build_tag: 'latest',
          ee_registry_tls_verify: 'true',
        },
      );
    });
  });

  describe('parseGitLabRepoFromSourceUrl', () => {
    it('returns null for undefined', () => {
      expect(parseGitLabRepoFromSourceUrl(undefined)).toBeNull();
    });

    it('returns null for empty string', () => {
      expect(parseGitLabRepoFromSourceUrl('')).toBeNull();
    });

    it('returns null for whitespace', () => {
      expect(parseGitLabRepoFromSourceUrl('   ')).toBeNull();
    });

    it('returns null for non-http protocol', () => {
      expect(
        parseGitLabRepoFromSourceUrl('ftp://gitlab.com/group/project'),
      ).toBeNull();
    });

    it('returns null for path with fewer than 2 segments', () => {
      expect(
        parseGitLabRepoFromSourceUrl('https://gitlab.com/single'),
      ).toBeNull();
    });

    it('parses /-/blob/ URL', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'https://gitlab.com/group/project/-/blob/main/ee/ee.yml',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'group/project',
        defaultRef: 'main',
        filePath: 'ee/ee.yml',
      });
    });

    it('parses /-/tree/ URL', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'https://gitlab.com/group/project/-/tree/develop/subdir',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'group/project',
        defaultRef: 'develop/subdir',
      });
    });

    it('parses /-/edit/ URL', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'https://gitlab.com/group/project/-/edit/main/ee/my-ee.yml',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'group/project',
        defaultRef: 'main',
        filePath: 'ee/my-ee.yml',
      });
    });

    it('parses subgroup project path', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'https://gitlab.com/org/sub/repo/-/blob/v1/ee.yml',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'org/sub/repo',
        defaultRef: 'v1',
        filePath: 'ee.yml',
      });
    });

    it('parses URL without /-/ as simple project path', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'https://gitlab.com/group/project',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'group/project',
        defaultRef: 'main',
      });
    });

    it('strips url: prefix', () => {
      const result = parseGitLabRepoFromSourceUrl(
        'url:https://gitlab.com/g/p/-/blob/main/f.yml',
      );
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'g/p',
        defaultRef: 'main',
        filePath: 'f.yml',
      });
    });

    it('returns null for malformed URL', () => {
      expect(parseGitLabRepoFromSourceUrl('not-a-url')).toBeNull();
    });
  });

  describe('resolveGitlabRepoForEeBuild', () => {
    it('throws when entity kind is not Component', () => {
      expect(() =>
        resolveGitlabRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Template',
          metadata: { name: 'my-ee' },
          spec: { type: 'execution-environment' },
        }),
      ).toThrow('Component entity');
    });

    it('throws when spec.type is not execution-environment', () => {
      expect(() =>
        resolveGitlabRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'my-ee' },
          spec: { type: 'service' },
        }),
      ).toThrow('execution-environment');
    });

    it('throws when no source annotations exist', () => {
      expect(() =>
        resolveGitlabRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: { name: 'my-ee', annotations: {} },
          spec: { type: 'execution-environment' },
        }),
      ).toThrow('missing a Git source annotation');
    });

    it('throws when URL is not parseable', () => {
      expect(() =>
        resolveGitlabRepoForEeBuild({
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'my-ee',
            annotations: {
              'backstage.io/source-location': 'url:ftp://internal/single',
            },
          },
          spec: { type: 'execution-environment' },
        }),
      ).toThrow('not a GitLab repository URL');
    });

    it('resolves from source-location with blob URL', () => {
      const result = resolveGitlabRepoForEeBuild({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });
      expect(result).toEqual({
        host: 'gitlab.com',
        projectPath: 'org/repo',
        ref: 'main',
        eeDir: 'ee',
        eeFileName: 'my-ee.yml',
      });
    });

    it('derives eeFileName from entity name when filePath is catalog-info.yaml', () => {
      const result = resolveGitlabRepoForEeBuild({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'custom-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/catalog-info.yaml',
          },
        },
        spec: { type: 'execution-environment' },
      });
      expect(result.eeFileName).toBe('custom-ee.yml');
      expect(result.eeDir).toBe('ee');
    });

    it('uses gitRefOverride when provided', () => {
      const result = resolveGitlabRepoForEeBuild(
        {
          apiVersion: 'backstage.io/v1alpha1',
          kind: 'Component',
          metadata: {
            name: 'my-ee',
            annotations: {
              'backstage.io/source-location':
                'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
            },
          },
          spec: { type: 'execution-environment' },
        },
        'release-1.0',
      );
      expect(result.ref).toBe('release-1.0');
    });

    it('uses entire defaultRef as ref when filePath is absent (tree URL)', () => {
      const result = resolveGitlabRepoForEeBuild({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/tree/main/ee-dir',
          },
        },
        spec: { type: 'execution-environment' },
      });
      expect(result.ref).toBe('main/ee-dir');
      expect(result.eeDir).toBeUndefined();
      expect(result.eeFileName).toBeUndefined();
    });

    it('does not misparse slashed branch names as ref + eeDir', () => {
      const result = resolveGitlabRepoForEeBuild({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/tree/release/2.5',
          },
        },
        spec: { type: 'execution-environment' },
      });
      expect(result.ref).toBe('release/2.5');
      expect(result.eeDir).toBeUndefined();
    });
  });

  describe('validateGitLabHost', () => {
    it('returns undefined for valid allowed host', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [{ host: 'gitlab.com', token: 'tok' }],
        },
      });
      expect(validateGitLabHost(config, 'gitlab.com')).toBeUndefined();
    });

    it('returns error for unsafe hostname', () => {
      const config = new ConfigReader({});
      expect(validateGitLabHost(config, 'evil.com\x00')).toBe(
        'Invalid GitLab host in entity URL',
      );
    });

    it('returns error for host not in integrations config', () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [{ host: 'gitlab.internal.com', token: 'tok' }],
        },
      });
      const result = validateGitLabHost(config, 'other-gitlab.example.com');
      expect(result).toContain('not allowed');
    });
  });

  describe('dispatchEeBuildGitlab', () => {
    const glConfig = new ConfigReader({
      integrations: {
        gitlab: [
          {
            host: 'gitlab.com',
            token: 'tok',
            apiBaseUrl: 'https://gitlab.com/api/v4',
          },
        ],
      },
    });
    const mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
    const gl = {
      host: 'gitlab.com',
      projectPath: 'org/repo',
      ref: 'main',
    };
    const parsedBody = {
      customRegistryUrl: 'quay.io/org',
      imageName: 'my-img',
      imageTag: 'latest',
      verifyTls: true,
    };

    function makeRes() {
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      return {
        res: { locals: {}, status, json } as any,
        status,
        json,
      };
    }

    beforeEach(() => {
      mockTriggerPipeline.mockReset();
    });

    it('sends 202 on successful dispatch with pipeline_id', async () => {
      mockTriggerPipeline.mockResolvedValue({
        ok: true,
        status: 201,
        pipelineId: 42,
        pipelineUrl: 'https://gitlab.com/org/repo/-/pipelines/42',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuildGitlab({
        response: res,
        logger: mockLogger,
        config: glConfig,
        gl,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        gitlabToken: 'gl-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Build started',
          pipeline_id: 42,
          pipeline_url: 'https://gitlab.com/org/repo/-/pipelines/42',
        }),
      );
    });

    it('sends 202 without pipeline_id when not returned', async () => {
      mockTriggerPipeline.mockResolvedValue({
        ok: true,
        status: 201,
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuildGitlab({
        response: res,
        logger: mockLogger,
        config: glConfig,
        gl,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        gitlabToken: 'gl-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith({ message: 'Build started' });
    });

    it('sends client error status on 4xx failure', async () => {
      mockTriggerPipeline.mockResolvedValue({
        ok: false,
        status: 422,
        statusText: 'Unprocessable Entity',
        bodyText: '{"message":"bad variables"}',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuildGitlab({
        response: res,
        logger: mockLogger,
        config: glConfig,
        gl,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        gitlabToken: 'gl-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(422);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('bad variables'),
        }),
      );
    });

    it('sends 502 on 5xx failure', async () => {
      mockTriggerPipeline.mockResolvedValue({
        ok: false,
        status: 500,
        statusText: 'Internal Server Error',
        bodyText: '',
      });

      const { res, status, json } = makeRes();
      await dispatchEeBuildGitlab({
        response: res,
        logger: mockLogger,
        config: glConfig,
        gl,
        eeDir: 'ee',
        eeFileName: 'ee.yml',
        gitlabToken: 'gl-tok',
        parsedBody,
      });

      expect(status).toHaveBeenCalledWith(502);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('Internal Server Error'),
        }),
      );
    });

    it('passes correct pipeline variables', async () => {
      mockTriggerPipeline.mockResolvedValue({ ok: true, status: 201 });

      const { res } = makeRes();
      await dispatchEeBuildGitlab({
        response: res,
        logger: mockLogger,
        config: glConfig,
        gl,
        eeDir: 'my/ee',
        eeFileName: 'ee.yml',
        gitlabToken: 'gl-tok',
        parsedBody,
      });

      expect(mockTriggerPipeline).toHaveBeenCalledWith('org/repo', 'main', [
        { key: 'EE_DIR', value: 'my/ee' },
        { key: 'EE_FILE_NAME', value: 'ee.yml' },
        { key: 'EE_REGISTRY', value: 'quay.io/org' },
        { key: 'EE_IMAGE_NAME', value: 'my-img' },
        { key: 'EE_IMAGE_BUILD_TAG', value: 'latest' },
        { key: 'EE_REGISTRY_TLS_VERIFY', value: 'true' },
      ]);
    });
  });

  describe('handleEeBuildDispatch', () => {
    const mockLogger = {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
      debug: jest.fn(),
    } as any;
    const parsedBody = {
      entityRef: 'component:default/my-ee',
      customRegistryUrl: 'quay.io/org',
      imageName: 'my-img',
      imageTag: 'latest',
      verifyTls: true,
    };

    function makeRes() {
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      return {
        res: { locals: {}, status, json } as any,
        status,
        json,
      };
    }

    it('returns 400 when eeDir is missing', async () => {
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'github',
        gh: { host: 'github.com', owner: 'o', repo: 'r', ref: 'main' },
        eeDir: undefined,
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: {} },
        response: res,
        logger: mockLogger,
        config: new ConfigReader({}),
        resolved,
        parsedBody,
      });
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('ee_dir/ee_file_name'),
        }),
      );
    });

    it('returns 400 when eeFileName is missing', async () => {
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'github',
        gh: { host: 'github.com', owner: 'o', repo: 'r', ref: 'main' },
        eeDir: 'ee',
        eeFileName: undefined,
      };
      await handleEeBuildDispatch({
        request: { headers: {} },
        response: res,
        logger: mockLogger,
        config: new ConfigReader({}),
        resolved,
        parsedBody,
      });
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('ee_dir/ee_file_name'),
        }),
      );
    });

    it('returns 400 when GitLab host validation fails', async () => {
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'gitlab',
        gl: {
          host: 'evil.com\x00',
          projectPath: 'org/repo',
          ref: 'main',
        },
        eeDir: 'ee',
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: {} },
        response: res,
        logger: mockLogger,
        config: new ConfigReader({}),
        resolved,
        parsedBody,
      });
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('Invalid GitLab host'),
        }),
      );
    });

    it('returns 400 when X-Gitlab-Token is missing', async () => {
      const config = new ConfigReader({
        integrations: {
          gitlab: [{ host: 'gitlab.com', token: 'tok' }],
        },
      });
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'gitlab',
        gl: { host: 'gitlab.com', projectPath: 'org/repo', ref: 'main' },
        eeDir: 'ee',
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: {} },
        response: res,
        logger: mockLogger,
        config,
        resolved,
        parsedBody,
      });
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('X-Gitlab-Token'),
        }),
      );
    });

    it('dispatches GitLab build on valid request', async () => {
      mockTriggerPipeline.mockResolvedValue({
        ok: true,
        status: 201,
        pipelineId: 99,
        pipelineUrl: 'https://gitlab.com/org/repo/-/pipelines/99',
      });
      const config = new ConfigReader({
        integrations: {
          gitlab: [
            {
              host: 'gitlab.com',
              token: 'tok',
              apiBaseUrl: 'https://gitlab.com/api/v4',
            },
          ],
        },
      });
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'gitlab',
        gl: { host: 'gitlab.com', projectPath: 'org/repo', ref: 'main' },
        eeDir: 'ee',
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: { 'x-gitlab-token': 'gl-tok' } },
        response: res,
        logger: mockLogger,
        config,
        resolved,
        parsedBody,
      });
      expect(mockTriggerPipeline).toHaveBeenCalled();
      expect(mockDispatchActionsWorkflow).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Build started', pipeline_id: 99 }),
      );
    });

    it('returns 400 when X-Github-Token is missing for GitHub provider', async () => {
      const config = new ConfigReader({
        integrations: {
          github: [{ host: 'github.com', token: 'tok' }],
        },
      });
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'github',
        gh: { host: 'github.com', owner: 'o', repo: 'r', ref: 'main' },
        eeDir: 'ee',
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: {} },
        response: res,
        logger: mockLogger,
        config,
        resolved,
        parsedBody,
      });
      expect(status).toHaveBeenCalledWith(400);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          error: expect.stringContaining('X-Github-Token'),
        }),
      );
    });

    it('dispatches GitHub build on valid request', async () => {
      mockDispatchActionsWorkflow.mockResolvedValue({
        ok: true,
        status: 200,
        workflowRunId: '456',
        workflowRunUrl: 'https://github.com/o/r/actions/runs/456',
      });
      const config = new ConfigReader({
        integrations: {
          github: [
            {
              host: 'github.com',
              token: 'tok',
              apiBaseUrl: 'https://api.github.com',
            },
          ],
        },
      });
      const { res, status, json } = makeRes();
      const resolved: ResolvedEeEntity = {
        provider: 'github',
        gh: { host: 'github.com', owner: 'o', repo: 'r', ref: 'main' },
        eeDir: 'ee',
        eeFileName: 'ee.yml',
      };
      await handleEeBuildDispatch({
        request: { headers: { 'x-github-token': 'gh-tok' } },
        response: res,
        logger: mockLogger,
        config,
        resolved,
        parsedBody,
      });
      expect(mockDispatchActionsWorkflow).toHaveBeenCalled();
      expect(mockTriggerPipeline).not.toHaveBeenCalled();
      expect(status).toHaveBeenCalledWith(202);
      expect(json).toHaveBeenCalledWith(
        expect.objectContaining({
          message: 'Build started',
          workflow_id: '456',
        }),
      );
    });
  });

  describe('resolveEntityAndRepo (GitLab path)', () => {
    const mockAuth = {
      getPluginRequestToken: jest.fn(),
    } as any;
    const mockCatalog = {
      getEntityByRef: jest.fn(),
    } as any;

    function makeRes() {
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      return {
        res: { locals: {}, status, json } as any,
        status,
        json,
      };
    }

    it('returns gitlab provider when entity has scm-provider: gitlab', async () => {
      const { res } = makeRes();
      res.locals[EE_BUILD_CATALOG_CREDENTIALS_LOCALS_KEY] = { token: 'tok' };
      mockAuth.getPluginRequestToken.mockResolvedValue({ token: 'cat-tok' });
      mockCatalog.getEntityByRef.mockResolvedValue({
        apiVersion: 'backstage.io/v1alpha1',
        kind: 'Component',
        metadata: {
          name: 'my-ee',
          annotations: {
            'ansible.io/scm-provider': 'gitlab',
            'backstage.io/source-location':
              'url:https://gitlab.com/org/repo/-/blob/main/ee/my-ee.yml',
          },
        },
        spec: { type: 'execution-environment' },
      });

      const result = await resolveEntityAndRepo(
        res,
        mockAuth,
        mockCatalog,
        'component:default/my-ee',
      );
      expect(result).toBeDefined();
      expect(result!.provider).toBe('gitlab');
      const glResult = result as Extract<typeof result, { provider: 'gitlab' }>;
      expect(glResult.gl.projectPath).toBe('org/repo');
      expect(glResult.gl.ref).toBe('main');
      expect(glResult.eeDir).toBe('ee');
      expect(glResult.eeFileName).toBe('my-ee.yml');
    });
  });
});
