import { fireEvent, screen, waitFor } from '@testing-library/react';
import { compatWrapper } from '@backstage/core-compat-api';
import { createFrontendPlugin } from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import portalScaffolderModule from '@ansible/portal-scaffolder-module';
import {
  CONTENT_TYPES,
  portalOperationsApiRef,
} from '@ansible/portal-extension-api';
import {
  CatalogItemActionBlueprint,
  createPortalScaffolderFieldBlueprints,
} from '@ansible/portal-extension-api/alpha';
import {
  createPortalCatalogPage,
  createPortalContributionProvider,
  createPortalScaffolderPlugin,
  PortalCatalogItemActions,
} from '@ansible/portal-extension-host/alpha';

jest.setTimeout(15000);
beforeAll(() => jest.spyOn(window, 'scrollTo').mockImplementation(() => {}));
afterAll(() => jest.restoreAllMocks());

const fieldName = 'ExternalField';
const contentTypes = [CONTENT_TYPES.PLAYBOOK_REPOSITORY];
const permission = createPermission({
  name: 'external.field.read',
  attributes: { action: 'read' },
});

function descriptor(id, entry, attachment) {
  return {
    manifest: {
      id,
      version: '1.0.0',
      apiVersion: '0.1.0',
      entitlements: [],
      capabilities: [
        {
          id: `${id}.capability`,
          ownerPlugin: id,
          displayName: 'External example',
          description: 'External example',
          minimumHostApiVersion: '0.1.0',
          appliesToContentTypes: contentTypes,
          entryPoints: [
            {
              id: `${id}.entry`,
              appliesToContentTypes: contentTypes,
              ...entry,
            },
          ],
        },
      ],
    },
    capabilityId: `${id}.capability`,
    entryPointId: `${id}.entry`,
    attachment,
  };
}

function fieldContributor(id) {
  const validation = jest.fn();
  const component = jest.fn(() => <div>External field widget</div>);
  const loader = jest.fn(async () => ({
    name: fieldName,
    component,
    validation,
  }));
  const plugin = createFrontendPlugin({
    pluginId: id,
    extensions: createPortalScaffolderFieldBlueprints('field', {
      ...descriptor(
        id,
        {
          label: 'External field',
          kind: 'scaffolder-field',
          surface: 'experience-slot',
          launches: { type: 'slot', targetSlot: 'scaffolder.fields' },
          requiredPermission: permission,
        },
        'scaffolder.fields',
      ),
      fieldName,
      loader,
    }),
  });
  return { plugin, loader, component, validation };
}

async function renderWizard(
  contributors,
  authorize = AuthorizeResult.ALLOW,
  useWrapper = false,
) {
  await renderTestApp({
    features: [
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [createPortalContributionProvider()],
      }),
      ...(useWrapper
        ? [createPortalScaffolderPlugin()]
        : [scaffolderPlugin, portalScaffolderModule]),
      ...contributors.map(({ plugin }) => plugin),
    ],
    initialRouteEntries: ['/external-create/templates/default/example'],
    config: {
      app: {
        extensions: [
          { 'page:scaffolder': { config: { path: '/external-create' } } },
        ],
      },
    },
    apis: [
      mockApis.permission({ authorize }),
      [catalogApiRef, { getEntityByRef: async () => undefined }],
      [
        scaffolderApiRef,
        {
          getTemplateParameterSchema: async () => ({
            title: 'External template',
            steps: [
              {
                title: 'Fields',
                schema: {
                  type: 'object',
                  properties: {
                    value: {
                      type: 'string',
                      default: 'example',
                      'ui:field': fieldName,
                    },
                  },
                },
              },
            ],
          }),
        },
      ],
    ],
  });
}

test.each([false, true])(
  'renders and validates a contributed field on the configured route (wrapper=%s)',
  async useWrapper => {
    const field = fieldContributor('external');
    await renderWizard([field], AuthorizeResult.ALLOW, useWrapper);
    await screen.findByText('External field widget', {}, { timeout: 5000 });
    expect(field.loader).toHaveBeenCalledTimes(1);
    fireEvent.click(await screen.findByRole('button', { name: 'Review' }));
    await waitFor(() =>
      expect(field.validation).toHaveBeenCalledWith(
        'example',
        expect.anything(),
        expect.anything(),
      ),
    );
  },
);

test('detects an absent field instead of treating the fallback as the widget', async () => {
  await renderWizard([]);
  await screen.findByRole('button', { name: 'Review' }, { timeout: 5000 });
  expect(screen.queryByText('External field widget')).toBeNull();
});

test('rejects duplicate field names before either widget renders', async () => {
  const fields = [fieldContributor('first'), fieldContributor('second')];
  await renderWizard(fields);
  await screen.findAllByText(
    /Duplicate scaffolder field name.*ExternalField/,
    {},
    { timeout: 5000 },
  );
  for (const field of fields) {
    expect(field.component).not.toHaveBeenCalled();
    expect(field.validation).not.toHaveBeenCalled();
  }
});

test('blocks field rendering and validation when permission is denied', async () => {
  const field = fieldContributor('external');
  await renderWizard([field], AuthorizeResult.DENY);
  const alert = await screen.findByRole('alert', {}, { timeout: 5000 });
  expect(alert.textContent).toContain('Field ExternalField is unavailable');
  expect(field.component).not.toHaveBeenCalled();
  expect(field.validation).not.toHaveBeenCalled();
});

test('passes a registered catalog action to the host at its configured route', async () => {
  const execute = jest.fn().mockResolvedValue({ result: {} });
  const registration = descriptor(
    'external-action',
    {
      label: 'External catalog action',
      kind: 'catalog-item-action',
      surface: 'catalog-item',
      requiredPermission: permission,
      launches: { type: 'operation', operationId: 'external-action.run' },
    },
    'catalog.item.actions',
  );
  const contributor = createFrontendPlugin({
    pluginId: 'external-action',
    extensions: [
      CatalogItemActionBlueprint.make({
        name: 'example',
        params: registration,
      }),
    ],
  });
  await renderTestApp({
    features: [
      contributor,
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          createPortalCatalogPage({
            path: '/external-catalog',
            loader: async actions =>
              compatWrapper(
                <PortalCatalogItemActions
                  actions={actions}
                  context={{
                    entity: {
                      apiVersion: 'backstage.io/v1alpha1',
                      kind: 'Component',
                      metadata: { name: 'example', namespace: 'default' },
                    },
                    contentType: CONTENT_TYPES.PLAYBOOK_REPOSITORY,
                    sourceKinds: ['git'],
                  }}
                  presentation="menu-item"
                />,
              ),
          }),
        ],
      }),
    ],
    initialRouteEntries: ['/external-catalog'],
    apis: [
      mockApis.permission({ authorize: AuthorizeResult.ALLOW }),
      [portalOperationsApiRef, { execute }],
    ],
  });
  const buttons = await screen.findAllByRole(
    'menuitem',
    { name: 'External catalog action' },
    { timeout: 5000 },
  );
  expect(buttons).toHaveLength(1);
  fireEvent.click(buttons[0]);
  await waitFor(() =>
    expect(execute).toHaveBeenCalledWith('external-action.run', {
      subject: { entityRef: 'component:default/example' },
    }),
  );
  expect(execute).toHaveBeenCalledTimes(1);
});

// Exercise the public route contract from packed libraries, with no workspace imports.
it('launches an external entity workflow using the packed route descriptor', async () => {
  const { createRouteRef, PageBlueprint } = await import(
    '@backstage/frontend-plugin-api'
  );
  const { EntityWorkflowBlueprint } = await import(
    '@ansible/portal-extension-api/alpha'
  );
  const { useParams, useLocation } = await import('react-router-dom');
  const routeRef = createRouteRef({ params: ['entityRef'] });
  const action = descriptor(
    'external-author',
    {
      label: 'Configure',
      kind: 'catalog-item-action',
      surface: 'catalog-item',
      requiredPermission: permission,
      launches: { type: 'workflow', workflowId: 'external-author.configure' },
    },
    'catalog.item.actions',
  );
  function Destination() {
    const { entityRef } = useParams();
    const { search } = useLocation();
    return (
      <div>
        Configure {entityRef}, return{' '}
        {new URLSearchParams(search).get('returnTo')}
      </div>
    );
  }
  const context = {
    entity: {
      apiVersion: 'backstage.io/v1alpha1',
      kind: 'Component',
      metadata: { name: 'repo', namespace: 'team-a' },
    },
    contentType: contentTypes[0],
  };
  await renderTestApp({
    features: [
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          PageBlueprint.make({
            params: {
              path: '/external-repos',
              loader: async () =>
                compatWrapper(
                  <PortalCatalogItemActions
                    actions={[action]}
                    context={context}
                    presentation="menu-item"
                  />,
                ),
            },
          }),
        ],
      }),
      createFrontendPlugin({
        pluginId: 'external-author',
        routes: { configure: routeRef },
        extensions: [
          EntityWorkflowBlueprint.make({
            params: { workflowId: 'external-author.configure', routeRef },
          }),
          CatalogItemActionBlueprint.make({ params: action }),
          PageBlueprint.make({
            params: {
              path: '/external-author/:entityRef',
              routeRef,
              loader: async () => compatWrapper(<Destination />),
            },
          }),
        ],
      }),
    ],
    apis: [mockApis.permission({ authorize: () => AuthorizeResult.ALLOW })],
    initialRouteEntries: ['/external-repos?owned=true'],
  });
  fireEvent.click(await screen.findByRole('menuitem', { name: 'Configure' }));
  expect(
    await screen.findByText(
      'Configure component:team-a/repo, return /external-repos?owned=true',
    ),
  ).toBeTruthy();
});
