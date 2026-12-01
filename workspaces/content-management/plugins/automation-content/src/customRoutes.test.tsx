import '@testing-library/jest-dom';
import type { Entity } from '@backstage/catalog-model';
import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiMock } from '@backstage/plugin-catalog-react/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import automationContentPlugin from './alpha';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';

jest.mock('./components/ContentCatalogBoundary', () => {
  const React = require('react');
  const { useLocation } = require('react-router-dom');

  function CurrentPath() {
    const { pathname } = useLocation();
    return React.createElement(
      'output',
      { 'data-testid': 'current-path' },
      pathname,
    );
  }

  return {
    ContentCatalogBoundary: ({ children }: { children: React.ReactNode }) =>
      React.createElement(
        React.Fragment,
        null,
        React.createElement(CurrentPath),
        children,
      ),
  };
});

jest.mock('@ansible/portal-plugin-sdk', () => {
  const actual = jest.requireActual('@ansible/portal-plugin-sdk');
  return {
    ...actual,
    EntityLinkButton: ({
      linkPath,
      children,
    }: {
      linkPath: string;
      children: React.ReactNode;
    }) => (
      <button type="button" data-link-path={linkPath}>
        {children}
      </button>
    ),
  };
});

const portal = createFrontendPlugin({
  pluginId: 'portal',
  extensions: [createPortalContributionProvider()],
});

const collection: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'sample-collection',
    title: 'Sample collection',
    description: 'Collection detail description',
    annotations: {
      'ansible.io/is-latest-version': 'true',
    },
  },
  spec: {
    type: 'ansible-collection',
    collection_full_name: 'sample_namespace.sample_collection',
    collection_namespace: 'sample_namespace',
    collection_name: 'sample_collection',
    collection_version: '1.0.0',
  },
};

const gitRepository: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'sample-repository',
    title: 'Sample repository',
    description: 'Repository detail description',
    annotations: {
      'ansible.io/scm-provider': 'github',
      'ansible.io/scm-organization': 'sample-org',
      'ansible.io/scm-repository': 'sample-repository',
      'ansible.io/scm-host': 'github.com',
      'backstage.io/source-location':
        'url:https://github.com/sample-org/sample-repository',
    },
  },
  spec: {
    type: 'git-repository',
    repository_collection_count: 0,
    repository_ee_count: 0,
  },
};

async function renderAt(path: string) {
  const catalogApi = catalogApiMock({ entities: [collection, gitRepository] });
  jest.spyOn(catalogApi, 'queryEntities').mockImplementation(async request => {
    const filter =
      request && 'filter' in request
        ? (request.filter as Record<string, string | string[]> | undefined)
        : undefined;
    const requestedType = filter?.['spec.type'];
    const entities = [collection, gitRepository].filter(
      entity => entity.spec?.type === requestedType,
    );

    return {
      items: entities,
      totalItems: entities.length,
      pageInfo: {},
    };
  });

  const fetchApi = {
    fetch: jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ content: { providers: [] }, results: {} }),
      text: async () => '',
    }),
  };

  // Let the lazy page and its permission check settle before querying its content.
  await act(async () => {
    renderTestApp({
      config: {
        app: {
          extensions: [
            {
              'page:automation-content/collections': {
                config: { path: '/content/collections' },
              },
            },
            {
              'page:automation-content/repositories': {
                config: { path: '/content/repositories' },
              },
            },
          ],
        },
      },
      features: [automationContentPlugin, catalogPlugin, portal],
      apis: [
        catalogApi,
        mockApis.permission({ authorize: AuthorizeResult.ALLOW }),
        [
          discoveryApiRef,
          { getBaseUrl: async () => 'http://localhost/api/catalog' },
        ],
        [fetchApiRef, fetchApi],
      ],
      initialRouteEntries: [path],
    });
  });
}

describe('content catalog pages mounted at custom paths', () => {
  it('keeps collection detail and breadcrumb navigation under the configured path', async () => {
    await renderAt('/content/collections');

    fireEvent.click(
      await screen.findByText('sample_namespace.sample_collection'),
    );

    expect(
      (await screen.findAllByText('Collection detail description')).length,
    ).toBeGreaterThan(0);

    const collectionLabels = screen.getAllByText('Collections', {
      exact: true,
    });
    fireEvent.click(collectionLabels[collectionLabels.length - 1]);

    await waitFor(() =>
      expect(screen.getByTestId('current-path')).toHaveTextContent(
        '/content/collections',
      ),
    );

    expect(await screen.findByPlaceholderText('Search')).toBeInTheDocument();
  });

  it('builds repository detail links under the configured path', async () => {
    await renderAt('/content/repositories/catalog');

    const repositoryLink = await screen.findByRole('button', {
      name: 'Sample repository',
    });
    expect(repositoryLink).toHaveAttribute(
      'data-link-path',
      '/content/repositories/sample-repository',
    );

    expect(
      screen.queryByText('Repository detail description'),
    ).not.toBeInTheDocument();
  });

  it('keeps repository detail, back, and tab navigation under the configured path', async () => {
    await renderAt('/content/repositories/sample-repository');

    expect(
      (await screen.findAllByText('Repository detail description')).length,
    ).toBeGreaterThan(0);

    const repositoryLabels = screen.getAllByText('Repositories', {
      exact: true,
    });
    fireEvent.click(repositoryLabels[repositoryLabels.length - 1]);

    await waitFor(() =>
      expect(screen.getByTestId('current-path')).toHaveTextContent(
        '/content/repositories/catalog',
      ),
    );

    fireEvent.click(await screen.findByRole('tab', { name: 'CI Activity' }));

    await waitFor(() =>
      expect(screen.getByTestId('current-path')).toHaveTextContent(
        '/content/repositories/ci-activity',
      ),
    );

    expect(
      await screen.findByRole('tab', { name: 'CI Activity' }),
    ).toHaveAttribute('aria-selected', 'true');
  });
});
