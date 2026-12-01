import { render, screen } from '@testing-library/react';
import { useApi } from '@backstage/core-plugin-api';
import { DynamicExtensionDiscovery } from '@ansible/portal-extension-host';
import { ContentCatalogBoundary } from './ContentCatalogBoundary';
import { automationContentManifest } from '../manifest';
import { syncPollingService } from './notifications';
import { invalidateCollections } from './CollectionsCatalog/collectionsInvalidation';
import { gitReposCache } from './GitRepositories/gitReposCache';

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: jest.fn(),
}));

jest.mock('@ansible/portal-extension-host', () => ({
  DynamicExtensionDiscovery: jest.fn(() => null),
}));

jest.mock('./notifications', () => ({
  syncPollingService: {
    initialize: jest.fn(),
    addInvalidator: jest.fn(() => jest.fn()),
  },
}));

jest.mock('./CollectionsCatalog/collectionsInvalidation', () => ({
  invalidateCollections: jest.fn(),
}));

jest.mock('./GitRepositories/gitReposCache', () => ({
  gitReposCache: { invalidateFetchedData: jest.fn() },
}));

describe('ContentCatalogBoundary', () => {
  const discoveryApi = { getBaseUrl: jest.fn() };
  const fetchApi = { fetch: jest.fn() };
  const unsubscribeCollections = jest.fn();
  const unsubscribeRepositories = jest.fn();

  beforeEach(() => {
    jest.clearAllMocks();
    (useApi as jest.Mock)
      .mockReturnValueOnce(discoveryApi)
      .mockReturnValueOnce(fetchApi);
    (syncPollingService.addInvalidator as jest.Mock)
      .mockReturnValueOnce(unsubscribeCollections)
      .mockReturnValueOnce(unsubscribeRepositories);
  });

  it('initializes polling, registers cache invalidators, and cleans them up', () => {
    const { unmount } = render(
      <ContentCatalogBoundary>
        <div>Catalog content</div>
      </ContentCatalogBoundary>,
    );

    expect(screen.getByText('Catalog content')).toBeInTheDocument();
    expect(syncPollingService.initialize).toHaveBeenCalledWith(
      discoveryApi,
      fetchApi,
    );
    expect(syncPollingService.addInvalidator).toHaveBeenCalledTimes(2);
    expect(DynamicExtensionDiscovery).toHaveBeenCalledWith(
      { manifests: [automationContentManifest] },
      {},
    );

    const [collectionInvalidator] = (
      syncPollingService.addInvalidator as jest.Mock
    ).mock.calls[0];
    const [repositoryInvalidator] = (
      syncPollingService.addInvalidator as jest.Mock
    ).mock.calls[1];
    collectionInvalidator();
    repositoryInvalidator();

    expect(invalidateCollections).toHaveBeenCalledTimes(1);
    expect(gitReposCache.invalidateFetchedData).toHaveBeenCalledTimes(1);

    unmount();

    expect(unsubscribeCollections).toHaveBeenCalledTimes(1);
    expect(unsubscribeRepositories).toHaveBeenCalledTimes(1);
  });
});
