import { useEffect, useState } from 'react';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { compatWrapper } from '@backstage/core-compat-api';
import { useApi } from '@backstage/core-plugin-api';
import {
  AppRootElementBlueprint,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import contentDevelopment from '@ansible/plugin-content-development/alpha';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import portalScaffolder from '@ansible/portal-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-scaffolder-module';

const eeFieldNames = [
  'AdditionalBuildStepsPicker',
  'BaseImagePicker',
  'EEFileNamePicker',
  'EETagsPicker',
  'FileUploadPicker',
  'MCPServersPicker',
  'PackagesPicker',
  'ScmSelector',
];

function FieldProbe() {
  const formFields = useApi(formFieldsApiRef);
  const contributions = useApi(portalContributionsApiRef);
  const [loaded, setLoaded] = useState<string>();
  useEffect(() => {
    void formFields.loadFormFields().then(
      fields => {
        setLoaded(
          fields
            .flatMap(field =>
              field && typeof field === 'object' && 'name' in field
                ? [String(field.name)]
                : [],
            )
            .filter(name => eeFieldNames.includes(name))
            .sort()
            .join(','),
        );
      },
      (error: Error) => setLoaded(error.message),
    );
  }, [formFields]);
  const owned = (contributions.scaffolderFields ?? [])
    .filter(field => field.manifest.id === 'content-development')
    .map(field => field.fieldName)
    .sort();

  return (
    <>
      <p data-testid="native-fields">{loaded ?? 'Loading fields'}</p>
      <p data-testid="content-development-fields">{owned.join(',')}</p>
    </>
  );
}

function CurrentPath() {
  const { pathname } = useLocation();
  return (
    <span data-testid="current-path" hidden>
      {pathname}
    </span>
  );
}

const portalHost = createFrontendPlugin({
  pluginId: 'portal',
  extensions: [
    createPortalContributionProvider(),
    AppRootElementBlueprint.make({
      name: 'current-path',
      params: { element: <CurrentPath /> },
    }),
    PageBlueprint.make({
      params: {
        path: '/field-probe',
        loader: async () => compatWrapper(<FieldProbe />),
      },
    }),
  ],
});

it.each([false, true])(
  'loads Content Development EE fields exactly once with portal-scaffolder installed=%s',
  async withLegacyPlugin => {
    await renderTestApp({
      features: [
        portalHost,
        scaffolderPlugin,
        portalScaffolderModule,
        contentDevelopment,
        ...(withLegacyPlugin ? [portalScaffolder] : []),
      ],
      initialRouteEntries: ['/field-probe'],
      apis: [mockApis.permission()],
    });

    expect(
      await screen.findByTestId('content-development-fields'),
    ).toHaveTextContent(eeFieldNames.join(','));
    expect(
      await screen.findByText(eeFieldNames.join(','), {
        selector: '[data-testid="native-fields"]',
      }),
    ).toBeInTheDocument();
  },
);

it('submits an EE definition through native Scaffolder without portal-scaffolder', async () => {
  const baseImage = 'registry.example/ee-minimal:latest';
  const scaffold = jest.fn().mockResolvedValue({ taskId: 'ee-task' });
  await renderTestApp({
    features: [
      portalHost,
      catalogPlugin,
      scaffolderPlugin,
      portalScaffolderModule,
      contentDevelopment,
    ],
    initialRouteEntries: ['/create/templates/default/ee-definition'],
    apis: [
      mockApis.permission(),
      [
        catalogApiRef,
        { getEntityByRef: jest.fn().mockResolvedValue(undefined) },
      ],
      [
        scaffolderApiRef,
        {
          getTemplateParameterSchema: jest.fn().mockResolvedValue({
            title: 'Create an EE definition',
            steps: [
              {
                title: 'Definition',
                schema: {
                  type: 'object',
                  required: ['baseImage', 'eeFileName'],
                  properties: {
                    baseImage: {
                      type: 'string',
                      title: 'Base image',
                      default: baseImage,
                      enum: [baseImage, 'custom'],
                      enumNames: ['Standard EE', 'Custom image'],
                      'ui:field': 'BaseImagePicker',
                    },
                    eeFileName: {
                      type: 'string',
                      title: 'Definition name',
                      default: 'my-ee',
                      'ui:field': 'EEFileNamePicker',
                    },
                  },
                },
              },
            ],
          }),
          scaffold,
          getTask: () => new Promise<never>(() => {}),
        },
      ],
    ],
  });

  expect(await screen.findAllByRole('radio')).toHaveLength(2);
  fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
  await waitFor(() =>
    expect(scaffold).toHaveBeenCalledWith(
      expect.objectContaining({
        templateRef: 'template:default/ee-definition',
        values: { baseImage, eeFileName: 'my-ee' },
      }),
    ),
  );
  await waitFor(() =>
    expect(screen.getByTestId('current-path')).toHaveTextContent(
      '/create/tasks/ee-task',
    ),
  );
});

it.each([
  ['GitHub', 'github', 'github.com'],
  ['GitLab', 'gitlab', 'gitlab.com'],
])(
  'preserves the native EE wizard through %s OAuth',
  async (providerLabel, provider, host) => {
    const wizardWait = { timeout: 10_000 };
    const providerToken = 'ee-provider-test-token';
    const backendOrigin = 'http://localhost:7007';
    const backendResponse = (data: unknown, status = 200) => ({
      ok: status === 200,
      status,
      statusText: status === 401 ? 'Unauthorized' : '',
      json: async () => data,
    });
    const fetch = jest.fn(async (url: string) => {
      const { pathname } = new URL(url);
      if (pathname.endsWith('/refresh')) return backendResponse({}, 401);
      if (pathname.endsWith('/user')) {
        return backendResponse({ login: 'test-user', username: 'test-user' });
      }
      if (pathname.endsWith('/user/orgs') || pathname.endsWith('/groups')) {
        return backendResponse([]);
      }
      return backendResponse({}, 404);
    });
    const originalFetch = globalThis.fetch;
    globalThis.fetch = fetch as unknown as typeof globalThis.fetch;
    const popupFrame = document.createElement('iframe');
    document.body.append(popupFrame);
    const popup = popupFrame.contentWindow!;
    Object.defineProperty(popup, 'closed', {
      configurable: true,
      value: false,
    });
    const open = jest.spyOn(window, 'open').mockReturnValue(popup);
    const scaffold = jest
      .fn()
      .mockResolvedValue({ taskId: 'published-ee-task' });

    try {
      await renderTestApp({
        features: [
          portalHost,
          catalogPlugin,
          scaffolderPlugin,
          portalScaffolderModule,
          contentDevelopment,
        ],
        initialRouteEntries: ['/create/templates/default/ee-definition'],
        config: {
          app: { baseUrl: 'http://localhost:3000', title: 'Automation Portal' },
          backend: { baseUrl: backendOrigin },
          enableExperimentalRedirectFlow: true,
          ansible: { ee: { usePopupOAuth: true } },
        },
        apis: [
          mockApis.permission(),
          [catalogApiRef, { getEntityByRef: async () => undefined }],
          [
            scaffolderApiRef,
            {
              getTemplateParameterSchema: async () => ({
                title: 'Publish an EE definition',
                steps: [
                  {
                    title: 'Definition',
                    schema: {
                      type: 'object',
                      properties: {
                        name: { type: 'string', title: 'Definition name' },
                      },
                    },
                  },
                  {
                    title: 'Publishing',
                    schema: {
                      type: 'object',
                      properties: {
                        description: {
                          type: 'string',
                          title: 'Publish description',
                        },
                        scm: {
                          type: 'object',
                          title: 'Source control provider',
                          'ui:field': 'ScmSelector',
                          'ui:options': {
                            providers: [
                              { label: providerLabel, provider, host },
                            ],
                            requestUserCredentials: {
                              secretsKey: 'USER_OAUTH_TOKEN',
                              additionalScopes: {
                                [provider]: ['additional-test-scope'],
                              },
                            },
                          },
                        },
                      },
                    },
                  },
                ],
              }),
              scaffold,
              getTask: () => new Promise<never>(() => {}),
            },
          ],
        ],
      });

      fireEvent.change(
        await screen.findByRole('textbox', { name: 'Definition name' }),
        { target: { value: 'network-ee' } },
      );
      fireEvent.click(await screen.findByRole('button', { name: 'Next' }));
      const description = await screen.findByRole('textbox', {
        name: 'Publish description',
      });
      fireEvent.change(description, { target: { value: 'My EE draft' } });
      fireEvent.mouseDown(
        await screen.findByRole('button', { name: 'Source control provider' }),
      );
      fireEvent.click(
        await screen.findByRole('option', { name: providerLabel }),
      );
      const authDialog = await screen.findByRole('dialog', {}, wizardWait);
      expect(
        within(authDialog).getByText(
          `Sign in to ${providerLabel} in a popup to publish this execution environment.`,
        ),
      ).toBeInTheDocument();
      fireEvent.click(
        within(authDialog).getByRole('button', { name: 'Log in' }),
      );
      await waitFor(() => expect(open).toHaveBeenCalledTimes(1));
      const authorizationUrl = new URL(String(open.mock.calls[0][0]));
      expect(authorizationUrl.pathname).toBe(`/api/auth/${provider}/start`);
      expect(authorizationUrl.searchParams.get('flow')).toBe('popup');
      expect(authorizationUrl.searchParams.get('scope')).toContain(
        'additional-test-scope',
      );
      expect(authorizationUrl.searchParams.has('redirectUrl')).toBe(false);

      const scopes = authorizationUrl.searchParams.get('scope');
      await act(async () => {
        window.dispatchEvent(
          new MessageEvent('message', {
            source: popup,
            origin: backendOrigin,
            data: {
              type: 'authorization_response',
              response: {
                providerInfo: { accessToken: providerToken, scope: scopes },
              },
            },
          }),
        );
      });
      // The dialog still hides the wizard from the accessibility tree during
      // its exit transition, even after the provider token has been accepted.
      await waitFor(
        () => expect(authDialog).not.toBeInTheDocument(),
        wizardWait,
      );
      expect(
        await screen.findByText(`Authenticated with ${host}`, {}, wizardWait),
      ).toBeVisible();
      expect(
        screen.getByRole('textbox', { name: 'Publish description' }),
      ).toHaveValue('My EE draft');
      const namespace = await waitFor(() => {
        const select = screen.getByRole('button', { name: 'Namespace' });
        expect(select).not.toHaveAttribute('aria-disabled', 'true');
        return select;
      }, wizardWait);
      fireEvent.mouseDown(namespace);
      fireEvent.click(
        await screen.findByRole('option', { name: 'test-user (personal)' }),
      );
      fireEvent.change(
        await screen.findByRole('textbox', { name: 'Repository Name' }),
        { target: { value: 'network-ee' } },
      );
      await screen.findByText('network-ee is available');
      fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
      await waitFor(() =>
        expect(scaffold).toHaveBeenCalledWith({
          templateRef: 'template:default/ee-definition',
          values: {
            name: 'network-ee',
            description: 'My EE draft',
            scm: {
              provider,
              providerLabel,
              org: 'test-user',
              repoName: 'network-ee',
              repoExists: false,
            },
          },
          secrets: { USER_OAUTH_TOKEN: providerToken },
        }),
      );
      await waitFor(() =>
        expect(screen.getByTestId('current-path')).toHaveTextContent(
          '/create/tasks/published-ee-task',
        ),
      );
      expect(JSON.stringify(window.sessionStorage)).not.toContain(
        providerToken,
      );
      expect(window.location.href).not.toContain(providerToken);
    } finally {
      open.mockRestore();
      popupFrame.remove();
      globalThis.fetch = originalFetch;
      window.sessionStorage.removeItem('scaffolder-oauth-pending');
    }
  },
  30_000,
);
