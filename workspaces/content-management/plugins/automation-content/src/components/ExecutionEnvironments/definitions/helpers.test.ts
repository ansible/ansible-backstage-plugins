// Jest's jsdom environment does not expose these browser globals.
// eslint-disable-next-line no-restricted-imports
import { TextDecoder, TextEncoder } from 'util';
import type { Entity } from '@backstage/catalog-model';
import {
  getEntityEEDefinitionUrl,
  isEntityBuildable,
  safeEEDefinitionUrl,
  savedEeBuildPath,
  toEEDefinitionUrl,
  downloadEntityAsTarArchive,
} from './helpers';

Object.assign(globalThis, { TextDecoder, TextEncoder });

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

  it('prefers the edit URL and accepts only HTTP URLs', () => {
    expect(
      getEntityEEDefinitionUrl({
        kind: 'Component',
        metadata: {
          name: 'ee-demo',
          annotations: {
            'backstage.io/edit-url': 'https://git.example/ee-demo.yml',
            'backstage.io/source-location': 'https://git.example/source',
          },
        },
      } as never),
    ).toBe('https://git.example/ee-demo.yml');
    expect(
      safeEEDefinitionUrl('url:https://git.example/catalog-info.yaml', 'ee'),
    ).toBe('https://git.example/ee.yml');
    expect(safeEEDefinitionUrl('ftp://git.example/ee.yml', 'ee')).toBeNull();
    expect(safeEEDefinitionUrl('not a URL', 'ee')).toBeNull();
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

  it('accepts valid GitHub and GitLab sources only', () => {
    const entity = (scm: string, location: string) =>
      ({
        metadata: {
          name: 'ee',
          annotations: {
            'ansible.io/scm-provider': scm,
            'backstage.io/source-location': location,
          },
        },
      } as never);

    expect(
      isEntityBuildable(entity('gitlab', 'https://gitlab.com/a/b/-/tree/main')),
    ).toBe(true);
    expect(isEntityBuildable(entity('github', 'https://github.com/a'))).toBe(
      false,
    );
    expect(
      isEntityBuildable(entity('bitbucket', 'https://bitbucket.org/a/b')),
    ).toBe(false);
    expect(isEntityBuildable(entity('github', 'ftp://github.com/a/b'))).toBe(
      false,
    );
  });
});

describe('definition archive download', () => {
  const entity = {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { name: 'ee-demo' },
    spec: {
      definition: 'version: 3',
      readme: '# EE',
      template: 'FROM scratch',
      ansible_cfg: '[defaults]',
      mcp_vars: 'token: hidden',
    },
  } as Entity;

  it('downloads all available files as a tar archive', () => {
    const click = jest
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation();
    const createObjectURL = jest.fn().mockReturnValue('blob:test');
    const revokeObjectURL = jest.fn();
    Object.defineProperty(URL, 'createObjectURL', {
      configurable: true,
      value: createObjectURL,
    });
    Object.defineProperty(URL, 'revokeObjectURL', {
      configurable: true,
      value: revokeObjectURL,
    });

    expect(downloadEntityAsTarArchive(entity)).toBe(true);
    expect(createObjectURL).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalled();
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:test');

    click.mockRestore();
  });

  it('does not download incomplete definitions', () => {
    expect(
      downloadEntityAsTarArchive({
        ...entity,
        spec: { definition: 'version: 3' },
      } as never),
    ).toBe(false);
  });
});
