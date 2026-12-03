import { SWRConfig } from 'swr';
import { useEffect, useState } from 'react';
import { AppRootWrapperBlueprint } from '@backstage/plugin-app-react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { compatWrapper } from '@backstage/core-compat-api';
import {
  createFrontendPlugin,
  createFrontendModule,
  PageBlueprint,
  useApi,
} from '@backstage/frontend-plugin-api';
import { renderTestApp, mockApis } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { scmAuthApiRef } from '@backstage/integration-react';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import type { Entity } from '@backstage/catalog-model';
import { CONTENT_TYPES } from '@ansible/portal-extension-api';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import {
  createPortalContributionProvider,
  NativeCatalogItemActions,
} from '@ansible/portal-extension-host/alpha';
import plugin from './alpha';
import { notificationStore } from './notifications';

beforeEach(() => notificationStore.clearAll());
import { eeBuildApiRef } from './ee-build/api';

it('loads the base image picker from the Content Development contribution', async () => {
  function FieldProbe() {
    const { scaffolderFields } = useApi(portalContributionsApiRef);
    const [loaded, setLoaded] = useState('');
    useEffect(() => {
      const field = scaffolderFields?.find(
        declaration => declaration.fieldName === 'BaseImagePicker',
      );
      void field?.loader().then(options => setLoaded(options.name));
    }, [scaffolderFields]);
    return <p>{loaded}</p>;
  }

  await renderTestApp({
    features: [
      plugin,
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          PageBlueprint.make({
            params: {
              path: '/field-probe',
              loader: async () => <FieldProbe />,
            },
          }),
        ],
      }),
    ],
    initialRouteEntries: ['/field-probe'],
    apis: [mockApis.permission()],
  });

  expect(await screen.findByText('BaseImagePicker')).toBeInTheDocument();
});

const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'saved-ee',
    namespace: 'team-a',
    annotations: {
      'backstage.io/source-location': 'url:https://github.com/acme/repo',
      'ansible.io/scm-provider': 'github',
    },
  },
  spec: { type: 'execution-environment' },
};
async function renderHost(
  allowed = true,
  contributor = true,
  initialRoute = '/definitions?owned=true',
) {
  const getCredentials = jest
    .fn()
    .mockResolvedValue({ token: 'test-scm-token' });
  const getEntityByRef = jest.fn().mockResolvedValue(entity);
  const triggerBuild = jest.fn().mockResolvedValue({
    accepted: true,
    workflowUrl: 'https://github.com/acme/repo/actions/runs/1',
  });
  await renderTestApp({
    features: [
      // Backstage's permission hook uses SWR. Each host gets an independent cache.
      createFrontendModule({
        pluginId: 'app',
        extensions: [
          AppRootWrapperBlueprint.make({
            name: 'test-permission-cache',
            params: {
              component: ({ children }) => (
                <SWRConfig value={{ provider: () => new Map() }}>
                  {children}
                </SWRConfig>
              ),
            },
          }),
        ],
      }),
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          PageBlueprint.make({
            params: {
              path: '/definitions',
              loader: async () =>
                compatWrapper(
                  <>
                    <h2>Saved definitions</h2>
                    <NativeCatalogItemActions
                      entity={entity}
                      contentType={
                        CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION
                      }
                    />
                  </>,
                ),
            },
          }),
        ],
      }),
      ...(contributor ? [plugin] : []),
    ],
    initialRouteEntries: [initialRoute],
    config: {
      permission: { enabled: true },
      ansible: { rhaap: { baseUrl: 'https://hub.example' } },
    },
    apis: [
      [catalogApiRef, { getEntityByRef }],
      [scmAuthApiRef, { getCredentials }],
      [eeBuildApiRef, { triggerBuild }],
      mockApis.permission({
        authorize: () =>
          allowed ? AuthorizeResult.ALLOW : AuthorizeResult.DENY,
      }),
    ],
  });
  return { getCredentials, getEntityByRef, triggerBuild };
}
describe('Content Development native composition', () => {
  it('launches the contributed build UI and returns to browsing on cancel', async () => {
    const apis = await renderHost();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Build' }));
    expect(await screen.findByRole('dialog')).toHaveTextContent(
      'Build execution environment image',
    );
    expect(apis.getEntityByRef).toHaveBeenCalledWith(
      'component:team-a/saved-ee',
    );
    expect(apis.getCredentials).toHaveBeenCalledWith({
      url: 'https://github.com/acme/repo',
    });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(
      await screen.findByRole('heading', { name: 'Saved definitions' }),
    ).toBeInTheDocument();
    expect(apis.triggerBuild).not.toHaveBeenCalled();
  });
  it('submits the existing owner API with scoped SCM credentials and preserves completion feedback', async () => {
    const apis = await renderHost();
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Build' }));
    await screen.findByRole('dialog');
    fireEvent.change(screen.getByTestId('ee-build-image-name'), {
      target: { value: 'team-a/ee' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Build' }));
    await waitFor(() =>
      expect(apis.triggerBuild).toHaveBeenCalledWith(
        expect.objectContaining({
          entityRef: 'component:team-a/saved-ee',
          imageName: 'team-a/ee',
          customRegistryUrl: 'hub.example',
        }),
        { scmToken: 'test-scm-token', scmProvider: 'github' },
      ),
    );
    expect(
      await screen.findByRole('heading', { name: 'Saved definitions' }),
    ).toBeInTheDocument();
    expect(screen.getByText('Build triggered')).toBeInTheDocument();
    expect(sessionStorage.getItem('self-service.ee-build.pending')).toBeNull();
  });
  it('reports a denied direct launch without following an external return URL', async () => {
    const apis = await renderHost(
      false,
      true,
      '/develop/ee/build/component:team-a%2Fsaved-ee?returnTo=https%3A%2F%2Fevil.example',
    );
    expect(await screen.findByText(/Build unavailable/)).toBeInTheDocument();
    expect(apis.getCredentials).not.toHaveBeenCalled();
    expect(apis.triggerBuild).not.toHaveBeenCalled();
  });
  it.each([
    [false, true],
    [true, false],
  ])(
    'keeps browsing usable when allowed=%s and contributor=%s',
    async (allowed, contributor) => {
      await renderHost(allowed, contributor);
      expect(
        await screen.findByRole('heading', { name: 'Saved definitions' }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: 'Build' }),
      ).not.toBeInTheDocument();
    },
  );
});
