import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { BrowserRouter, useNavigate } from 'react-router-dom';
import {
  createFrontendModule,
  createFrontendPlugin,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import { RouterBlueprint } from '@backstage/plugin-app-react';
import catalog from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolder from '@backstage/plugin-scaffolder/alpha';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import aapModuleAutomation from '@ansible/plugin-aap-module-automation/alpha';
import { automationContentApiRef } from '@ansible/plugin-automation-content';
import automationContent from '@ansible/plugin-automation-content/alpha';
import { rhAapAuthApiRef } from '@ansible/portal-extension-api';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import portalScaffolder from '@ansible/portal-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-scaffolder-module';

const template = 'use-execution-environment-in-controller';
const registry = 'registry.example.com';
const repository = 'team/network-ee';
const image = `${registry}/${repository}:stable`;
const wizardPath = `/create/templates/team-a/${template}`;
const userToken = 'controller-user-token';
// The launch loads the legacy route and then the native wizard under coverage.
const wizardWait = { timeout: 30_000 };
const testTimeout = 90_000;

function ControllerLaunch() {
  const navigate = useNavigate();
  return (
    <button
      onClick={() =>
        navigate(`/self-service${wizardPath}`, {
          state: {
            initialFormData: { name: 'network-ee', image, token: 'discard-me' },
            controllerRepository: { registry, repository },
          },
        })
      }
    >
      Launch Controller template
    </button>
  );
}

const portal = createFrontendPlugin({
  pluginId: 'portal',
  extensions: [
    createPortalContributionProvider(),
    PageBlueprint.make({
      params: {
        path: '/launch-controller',
        loader: async () => <ControllerLaunch />,
      },
    }),
  ],
});

// Scaffolder reads prefill from window.location.search, so exercise a browser
// history transition rather than renderTestApp's default memory router.
const browserRouter = createFrontendModule({
  pluginId: 'app',
  extensions: [
    RouterBlueprint.make({
      params: {
        component: ({ children }) => <BrowserRouter>{children}</BrowserRouter>,
      },
    }),
  ],
});

const originalPath = window.location.href;
const originalState = window.history.state;

afterEach(() => {
  cleanup();
  window.history.replaceState(originalState, '', originalPath);
});

async function launchControllerTemplate(
  nativeTemplatesEnabled: boolean,
  legacy = true,
) {
  const pickerQuery = new URLSearchParams({
    create: 'use-in-controller',
    eeName: 'network-ee',
    eeImage: image,
    eeRegistry: registry,
    eeRepository: repository,
  });
  window.history.replaceState(
    null,
    '',
    legacy
      ? '/launch-controller'
      : `/content/ee/use-in-controller?${pickerQuery}`,
  );
  const scaffold = jest
    .fn()
    .mockResolvedValue({ taskId: 'controller-ee-task' });
  const getEERepository = jest.fn().mockResolvedValue({
    tags: [
      {
        tag: 'stable',
        taggedPullReference: image,
        digest: 'sha256:stable-image',
      },
    ],
    digests: [],
  });

  await renderTestApp({
    config: {
      app: {
        baseUrl: 'http://localhost:3000',
        extensions: [
          { 'sub-page:scaffolder/templates': nativeTemplatesEnabled },
        ],
      },
      backend: { baseUrl: 'http://localhost:7007' },
    },
    features: [
      browserRouter,
      portal,
      catalog,
      scaffolder,
      portalScaffolderModule,
      ...(legacy ? [portalScaffolder] : []),
      automationContent,
      aapModuleAutomation,
    ],
    apis: [
      mockApis.permission(),
      [rhAapAuthApiRef, { getAccessToken: async () => userToken }],
      [
        catalogApiRef,
        {
          getEntityByRef: async () => undefined,
          getEntities: async () => ({
            items: [
              {
                apiVersion: 'scaffolder.backstage.io/v1beta3',
                kind: 'Template',
                metadata: {
                  name: template,
                  namespace: 'team-a',
                  title: 'Controller EE registration',
                },
              },
            ],
          }),
        },
      ],
      [automationContentApiRef, { getEERepository }],
      [
        scaffolderApiRef,
        {
          getTemplateParameterSchema: async () => ({
            title: 'Use an execution environment in Controller',
            formDecorators: [{ id: 'ansible.aap-user-token' }],
            steps: [
              {
                title: 'Execution environment',
                schema: {
                  type: 'object',
                  required: ['name', 'image'],
                  properties: {
                    name: {
                      type: 'string',
                      title: 'Execution environment name',
                    },
                    image: {
                      type: 'string',
                      'ui:field': 'EEImageVersionPicker',
                    },
                  },
                },
              },
            ],
          }),
          getTask: jest.fn(() => new Promise<never>(() => {})),
          scaffold,
        },
      ],
    ],
  });

  fireEvent.click(
    await screen.findByRole(
      'button',
      {
        name: legacy
          ? 'Launch Controller template'
          : 'Controller EE registration',
      },
      wizardWait,
    ),
  );
  return { getEERepository, scaffold };
}

it.each([
  ['the legacy link', true],
  ['Content Management with the old plugin absent', false],
] as const)(
  'submits a native Controller task with image prefill from %s',
  async (_source, legacy) => {
    const { getEERepository, scaffold } = await launchControllerTemplate(
      true,
      legacy,
    );

    // Only the native wizard has Review. The legacy form can render the same
    // fields, so waiting for an input alone does not prove that we handed off.
    const review = await screen.findByRole(
      'button',
      { name: 'Review' },
      wizardWait,
    );
    expect(window.location.pathname).toBe(wizardPath);
    expect(new URLSearchParams(window.location.search).get('formData')).toBe(
      JSON.stringify({ name: 'network-ee', image }),
    );
    expect(
      screen.getByRole('textbox', {
        name: /execution environment name/i,
      }),
    ).toHaveValue('network-ee');
    expect(await screen.findByText(image, {}, wizardWait)).toBeInTheDocument();
    await waitFor(
      () => expect(getEERepository).toHaveBeenCalledWith(registry, repository),
      wizardWait,
    );

    fireEvent.click(review);
    fireEvent.click(
      await screen.findByRole('button', { name: 'Create' }, wizardWait),
    );
    await waitFor(
      () =>
        expect(scaffold).toHaveBeenCalledWith({
          templateRef: `template:team-a/${template}`,
          values: { name: 'network-ee', image },
          secrets: { aapToken: userToken },
        }),
      wizardWait,
    );
    await waitFor(
      () =>
        expect(window.location.pathname).toBe(
          '/create/tasks/controller-ee-task',
        ),
      wizardWait,
    );
    expect(window.location.search).toBe('');
    expect(JSON.stringify(window.sessionStorage)).not.toContain(userToken);
  },
  testTimeout,
);

it(
  'opens the legacy Controller wizard when the native Templates tab is disabled',
  async () => {
    await launchControllerTemplate(false);

    expect(
      await screen.findByRole(
        'textbox',
        { name: /execution environment name/i },
        wizardWait,
      ),
    ).toHaveValue('network-ee');
    expect(window.location.pathname).toBe(`/self-service${wizardPath}`);
  },
  testTimeout,
);
