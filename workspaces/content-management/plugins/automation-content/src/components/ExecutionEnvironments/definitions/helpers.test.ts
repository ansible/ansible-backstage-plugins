import type { Entity } from '@backstage/catalog-model';
// Jest's jsdom environment does not expose these browser globals.
// eslint-disable-next-line no-restricted-imports
import { TextDecoder, TextEncoder } from 'util';
import {
  getEntityEEDefinitionUrl,
  safeEEDefinitionUrl,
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
