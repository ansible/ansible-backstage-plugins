import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import {
  AppRootElementBlueprint,
  createFrontendPlugin,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import contentDevelopment from './alpha';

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
  ],
});

it.each([
  ['GitHub', 'github', 'github.com'],
  ['GitLab', 'gitlab', 'gitlab.com'],
])(
  'preserves the native EE wizard through %s OAuth',
  async (providerLabel, provider, host) => {
    // Lazy routes and form fields can take longer to render under CI coverage.
    const wizardWait = { timeout: 30_000 };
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
        await screen.findByRole(
          'textbox',
          { name: 'Definition name' },
          wizardWait,
        ),
        { target: { value: 'network-ee' } },
      );
      fireEvent.click(
        await screen.findByRole('button', { name: 'Next' }, wizardWait),
      );
      const description = await screen.findByRole(
        'textbox',
        { name: 'Publish description' },
        wizardWait,
      );
      fireEvent.change(description, { target: { value: 'My EE draft' } });
      fireEvent.mouseDown(
        await screen.findByRole(
          'button',
          { name: 'Source control provider' },
          wizardWait,
        ),
      );
      fireEvent.click(
        await screen.findByRole('option', { name: providerLabel }, wizardWait),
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
      await waitFor(() => expect(open).toHaveBeenCalledTimes(1), wizardWait);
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
        await screen.findByRole(
          'option',
          { name: 'test-user (personal)' },
          wizardWait,
        ),
      );
      fireEvent.change(
        await screen.findByRole(
          'textbox',
          { name: 'Repository Name' },
          wizardWait,
        ),
        { target: { value: 'network-ee' } },
      );
      await screen.findByText('network-ee is available', {}, wizardWait);
      fireEvent.click(
        await screen.findByRole('button', { name: 'Review' }, wizardWait),
      );
      fireEvent.click(
        await screen.findByRole('button', { name: 'Create' }, wizardWait),
      );
      await waitFor(
        () =>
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
        wizardWait,
      );
      await waitFor(
        () =>
          expect(screen.getByTestId('current-path')).toHaveTextContent(
            '/create/tasks/published-ee-task',
          ),
        wizardWait,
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
  90_000,
);
