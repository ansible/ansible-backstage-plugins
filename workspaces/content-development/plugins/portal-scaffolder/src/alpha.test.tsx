import '@testing-library/jest-dom';
import {
  act,
  cleanup,
  fireEvent,
  screen,
  waitFor,
} from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
  SubPageBlueprint,
  type FrontendFeature,
} from '@backstage/frontend-plugin-api';
import { useApi } from '@backstage/core-plugin-api';
import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { compatWrapper } from '@backstage/core-compat-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import {
  scmAuthApiRef,
  scmIntegrationsApiRef,
} from '@backstage/integration-react';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import scaffolderFrontendPlugin from '@backstage/plugin-scaffolder/alpha';
import { formFieldsApiRef } from '@backstage/plugin-scaffolder-react/alpha';
import {
  contributionRegistry,
  CONTENT_TYPES,
} from '@ansible/portal-extension-api';
import {
  createPortalScaffolderFieldBlueprints,
  ScaffolderFieldBlueprint,
  type ScaffolderFieldDescriptor,
} from '@ansible/portal-extension-api/alpha';
import plugin from './alpha';
import { createPortalContributionProvider } from '@ansible/portal-extension-host/alpha';
import { notificationStore } from './components/notifications';

afterEach(() => notificationStore.clearAll());

const portalHost = createFrontendPlugin({
  pluginId: 'portal',
  extensions: [createPortalContributionProvider()],
});

function NativeFormFieldsProbe() {
  const formFieldsApi = useApi(formFieldsApiRef);
  const [fieldNames, setFieldNames] = useState<string[]>();
  useEffect(() => {
    void formFieldsApi
      .loadFormFields()
      .then(fields =>
        setFieldNames(
          fields.map(field => (field as unknown as { name: string }).name),
        ),
      );
  }, [formFieldsApi]);
  return (
    <div data-testid="native-form-fields">
      {fieldNames?.join(',') ?? 'loading'}
    </div>
  );
}

const nativeFormFieldsProbePlugin = createFrontendPlugin({
  pluginId: 'native-form-fields-probe',
  extensions: [
    PageBlueprint.make({
      name: 'native-form-fields-probe',
      params: {
        path: '/native-form-fields-probe',
        title: 'Native form fields probe',
        loader: async () => compatWrapper(<NativeFormFieldsProbe />),
      },
    }),
  ],
});

const mockSuperuser = jest.fn(() => ({ isSuperuser: true, loading: false }));
jest.mock('./hooks', () => ({
  ...jest.requireActual('./hooks'),
  useIsSuperuser: () => mockSuperuser(),
}));

jest.mock('./components/CreateTask/formExtraFields', () => ({
  formExtraFields: [],
}));
jest.mock('./components/Home', () => ({
  TemplatesRoutesPage: () => (
    <div data-testid="templates-content">Portal templates</div>
  ),
}));
const mockValidation = jest.fn();
jest.mock('./components/CreateTask/StepForm', () => ({
  StepForm: ({ nativeFields, submitFunction }: any) => (
    <>
      {nativeFields?.map((field: any) => (
        <p key={field.name}>
          {field.name}:{' '}
          {field.validation === mockValidation
            ? 'validator preserved'
            : 'validator missing'}
        </p>
      ))}
      <button
        onClick={() =>
          void submitFunction(
            { repoUrl: 'github.com?owner=org&repo=repo' },
            { SCM_TOKEN: 'test-secret' },
          )
        }
      >
        Submit test task
      </button>
    </>
  ),
}));

const declaration: ScaffolderFieldDescriptor = {
  manifest: {
    id: 'contributor',
    version: '1.0.0',
    apiVersion: '0.1.0',
    entitlements: [],
    capabilities: [
      {
        id: 'contributor.authoring',
        ownerPlugin: 'contributor',
        displayName: 'Authoring',
        description: 'Authoring',
        minimumHostApiVersion: '0.1.0',
        appliesToContentTypes: [CONTENT_TYPES.PLAYBOOK_REPOSITORY],
        entryPoints: [
          {
            id: 'contributor.url-field',
            label: 'URL',
            kind: 'scaffolder-field',
            surface: 'experience-slot',
            appliesToContentTypes: [CONTENT_TYPES.PLAYBOOK_REPOSITORY],
            launches: { type: 'slot', targetSlot: 'scaffolder.fields' },
          },
        ],
      },
    ],
  },
  capabilityId: 'contributor.authoring',
  entryPointId: 'contributor.url-field',
  fieldName: 'RepositoryURL',
  attachment: 'scaffolder.fields',
  loader: async () => ({
    name: 'RepositoryURL',
    component: () => null,
    validation: mockValidation,
  }),
};

it('provides a native sidebar icon for the self-service templates section', async () => {
  await renderTestApp({
    features: [portalHost, plugin],
    initialRouteEntries: ['/self-service'],
    apis: [mockApis.permission()],
  });
  await screen.findByTestId('templates-content', {}, { timeout: 10000 });
  const templateIcon = screen
    .getByRole('link', { name: 'Templates' })
    .querySelector('svg path')
    ?.getAttribute('d');
  expect(templateIcon).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'History' })).toBeNull();
  expect(
    screen.queryByRole('link', { name: 'Execution Environments' }),
  ).toBeNull();
});

it('keeps the native Scaffolder fields unchanged when Portal Scaffolder is installed', async () => {
  async function loadFieldNames(features: FrontendFeature[]) {
    cleanup();
    await renderTestApp({
      features,
      initialRouteEntries: ['/native-form-fields-probe'],
      apis: [mockApis.permission()],
    });
    const fieldCount = await screen.findByTestId('native-form-fields');
    await waitFor(() => expect(fieldCount.textContent).not.toBe('loading'));
    return (fieldCount.textContent ?? '').split(',').filter(Boolean).sort();
  }

  const baseFieldNames = await loadFieldNames([
    portalHost,
    scaffolderFrontendPlugin,
    nativeFormFieldsProbePlugin,
  ]);
  const contributedFieldNames = await loadFieldNames([
    portalHost,
    scaffolderFrontendPlugin,
    plugin,
    nativeFormFieldsProbePlugin,
  ]);

  expect(contributedFieldNames).toEqual(baseFieldNames);
});

it('blocks native submission when an optional field with no default fails to load', async () => {
  const scaffold = jest.fn();
  await renderTestApp({
    features: [
      portalHost,
      scaffolderFrontendPlugin,
      createFrontendPlugin({
        pluginId: 'contributor',
        extensions: [
          ...createPortalScaffolderFieldBlueprints('url', {
            ...declaration,
            loader: jest.fn().mockRejectedValue(new Error('Chunk unavailable')),
          }),
        ],
      }),
    ],
    initialRouteEntries: ['/create/templates/default/register-repo'],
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
            title: 'Register repository',
            steps: [
              {
                title: 'Details',
                schema: {
                  type: 'object',
                  properties: {
                    repoUrl: { type: 'string', 'ui:field': 'RepositoryURL' },
                  },
                },
              },
            ],
          }),
          scaffold,
        },
      ],
    ],
  });
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Field RepositoryURL could not be loaded',
  );
  const review = await screen.findByRole('button', { name: 'Review' });
  await act(async () => {
    fireEvent.click(review);
  });
  expect(
    screen.queryByRole('button', { name: 'Create' }),
  ).not.toBeInTheDocument();
  expect(scaffold).not.toHaveBeenCalled();
});

it('discovers native fields on the real Portal wizard route and keeps the existing task/secrets flow', async () => {
  const scaffold = jest.fn().mockResolvedValue({ taskId: 'test-task' });
  const getTemplateParameterSchema = jest.fn().mockResolvedValue({
    title: 'Register repository',
    steps: [
      {
        title: 'Repository',
        schema: {
          properties: {
            repoUrl: { type: 'string', 'ui:field': 'RepositoryURL' },
          },
        },
      },
    ],
  });
  await renderTestApp({
    features: [
      portalHost,
      plugin,
      createFrontendPlugin({
        pluginId: 'contributor',
        extensions: [
          ScaffolderFieldBlueprint.make({ name: 'url', params: declaration }),
        ],
      }),
    ],
    initialRouteEntries: [
      '/self-service/create/templates/default/register-repo?portalFrontend=nfs',
    ],
    apis: [
      [scaffolderApiRef, { getTemplateParameterSchema, scaffold }],
      [catalogApiRef, { getEntityByRef: async () => undefined }],
      mockApis.permission(),
    ],
  });
  expect(
    await screen.findByText(
      'RepositoryURL: validator preserved',
      {},
      { timeout: 10000 },
    ),
  ).toBeInTheDocument();
  expect(getTemplateParameterSchema).toHaveBeenCalledWith(
    'template:default/register-repo',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Submit test task' }));
  await waitFor(() =>
    expect(scaffold).toHaveBeenCalledWith({
      templateRef: 'template:default/register-repo',
      values: { repoUrl: 'github.com?owner=org&repo=repo' },
      secrets: { SCM_TOKEN: 'test-secret' },
    }),
  );
  expect(contributionRegistry.getScaffolderFields()).toEqual([]);
});

const controllerTemplatePath = '/create/templates/team-a/register-ee';
const controllerPrefill = {
  name: 'my-ee',
  image: 'registry.example/my-ee:latest',
};
const controllerRepository = {
  registry: 'registry.example',
  repository: 'my-ee',
};
const nativeTemplate = createRouteRef({
  params: ['namespace', 'templateName'],
});

function NativeControllerDestination() {
  const { search, state } = useLocation();
  return (
    <output data-testid="native-controller-destination">
      {JSON.stringify({
        prefill: JSON.parse(
          new URLSearchParams(search).get('formData') ?? '{}',
        ),
        state,
      })}
    </output>
  );
}

const controllerScaffolder = createFrontendPlugin({
  pluginId: 'scaffolder',
  routes: { selectedTemplate: nativeTemplate },
  extensions: [
    PageBlueprint.make({ params: { path: '/create', title: 'Create' } }),
    SubPageBlueprint.make({
      name: 'templates',
      attachTo: { id: 'page:scaffolder', input: 'pages' },
      params: {
        path: 'templates',
        title: 'Templates',
        loader: async () => <div>Native templates</div>,
      },
    }),
    PageBlueprint.make({
      name: 'wizard',
      params: {
        path: '/create/templates/:namespace/:templateName',
        routeRef: nativeTemplate,
        loader: async () => <NativeControllerDestination />,
      },
    }),
  ],
});

const controllerPageWait = { timeout: 15_000 };

async function launchController(prefill: { name?: string; image?: string }) {
  function Launch() {
    const navigate = useNavigate();
    return (
      <button
        onClick={() =>
          navigate(`/self-service${controllerTemplatePath}`, {
            state: {
              initialFormData: { ...prefill, extra: 'discard' },
              controllerRepository,
            },
          })
        }
      >
        Launch Controller template
      </button>
    );
  }
  await renderTestApp({
    features: [
      portalHost,
      plugin,
      controllerScaffolder,
      createFrontendPlugin({
        pluginId: 'controller-launch-fixture',
        extensions: [
          PageBlueprint.make({
            params: {
              path: '/launch-controller',
              loader: async () => <Launch />,
            },
          }),
        ],
      }),
    ],
    initialRouteEntries: ['/launch-controller'],
    apis: [
      mockApis.permission(),
      [
        scaffolderApiRef,
        {
          getTemplateParameterSchema: async () => ({
            title: 'Legacy template',
            steps: [],
          }),
        },
      ],
      [catalogApiRef, { getEntityByRef: async () => undefined }],
    ],
  });
  fireEvent.click(
    await screen.findByRole(
      'button',
      { name: 'Launch Controller template' },
      controllerPageWait,
    ),
  );
}

it('hands a complete Controller prefill off to the configured native wizard', async () => {
  await launchController(controllerPrefill);
  const destination = await screen.findByTestId(
    'native-controller-destination',
    {},
    controllerPageWait,
  );
  expect(JSON.parse(destination.textContent!)).toEqual({
    prefill: controllerPrefill,
    state: { controllerRepository },
  });
}, 40_000);

it.each([
  { scenario: 'empty name', prefill: { ...controllerPrefill, name: '' } },
  { scenario: 'missing name', prefill: { image: controllerPrefill.image } },
  { scenario: 'empty image', prefill: { ...controllerPrefill, image: '' } },
  { scenario: 'missing image', prefill: { name: controllerPrefill.name } },
])(
  'keeps the legacy wizard for a Controller handoff with $scenario',
  async ({ prefill }) => {
    await launchController(prefill);
    expect(
      await screen.findByRole(
        'button',
        { name: 'Submit test task' },
        controllerPageWait,
      ),
    ).toBeInTheDocument();
    expect(
      screen.queryByTestId('native-controller-destination'),
    ).not.toBeInTheDocument();
  },
  40_000,
);

it.each([
  ['/self-service/catalog', 'Portal templates'],
  ['/self-service/catalog/default/example', 'Portal templates'],
])(
  'discovers the section route %s without falling back to templates',
  async (path, title) => {
    await renderTestApp({
      features: [portalHost, plugin, catalogImportPlugin],
      initialRouteEntries: [path],
      apis: [mockApis.permission()],
    });
    expect(await screen.findByText(title)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.queryByTestId('templates-content') !== null).toBe(
        title === 'Portal templates',
      ),
    );
  },
);

it('does not expose catalog import to a non-superuser', async () => {
  mockSuperuser.mockReturnValueOnce({ isSuperuser: false, loading: false });
  await renderTestApp({
    features: [portalHost, plugin, catalogImportPlugin],
    initialRouteEntries: ['/self-service/catalog-import'],
    apis: [mockApis.permission()],
  });
  expect(await screen.findByTestId('templates-content')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Analyze' }),
  ).not.toBeInTheDocument();
});

it('redirects the registration bookmark to the configured native Catalog Import page', async () => {
  await renderTestApp({
    features: [portalHost, plugin, catalogImportPlugin],
    initialRouteEntries: ['/self-service/catalog-import'],
    config: {
      backend: { baseUrl: 'http://localhost:7007' },
      app: {
        extensions: [
          { 'page:catalog-import': { config: { path: '/register' } } },
        ],
      },
    },
    apis: [
      mockApis.permission(),
      [catalogApiRef, {}],
      [scmAuthApiRef, {}],
      [scmIntegrationsApiRef, {}],
    ],
  });

  expect(
    await screen.findByRole('button', { name: 'Analyze' }, { timeout: 10_000 }),
  ).toBeInTheDocument();
}, 30_000);

it('shows a not-found page if the host has no native Catalog Import route', async () => {
  await renderTestApp({
    features: [portalHost, plugin],
    initialRouteEntries: ['/self-service/catalog-import'],
    apis: [mockApis.permission()],
  });

  expect(
    await screen.findByText('ERROR 404: Catalog Import is unavailable'),
  ).toBeInTheDocument();
});
