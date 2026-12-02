import { useApiHolder } from '@backstage/core-plugin-api';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { compatWrapper } from '@backstage/core-compat-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import {
  AuthorizeResult,
  createPermission,
} from '@backstage/plugin-permission-common';
import {
  CONTENT_TYPES,
  portalOperationsApiRef,
  type PluginManifest,
} from '@ansible/portal-extension-api';
import {
  CatalogItemActionBlueprint,
  portalContributionsApiRef,
  EntityActionBlueprint,
  EntityWorkflowBlueprint,
  type EntityActionDescriptor,
  type EntityWorkflowDescriptor,
} from '@ansible/portal-extension-api/alpha';
import { createPortalContributionProvider } from './createPortalContributionProvider';
import { PortalEntitySurface } from './PortalEntityActions';
import { NativeCatalogItemActions } from './NativeCatalogItemActions';
import { NativeEntityActionMenu } from './NativeEntityActionMenu';
import { useNativeEntityPage } from './useNativeEntityPage';
import { collectEntityActions } from './validateEntityAction';
import {
  collectEntityWorkflows,
  resolveEntityWorkflowReturnPath,
} from './entityWorkflows';
import { useParams, useLocation } from 'react-router-dom';

const contentType = CONTENT_TYPES.PLAYBOOK_REPOSITORY;
const context = {
  entity: {
    apiVersion: 'backstage.io/v1alpha1',
    kind: 'Component',
    metadata: { namespace: 'team-a', name: 'same-name' },
  },
  contentType,
};
const routeRef = createRouteRef({ params: ['entityRef'] });
const workflow: EntityWorkflowDescriptor = {
  ownerPlugin: 'author',
  workflowId: 'author.edit',
  routeRef,
};
const manifest: PluginManifest = {
  id: 'author',
  version: '1.0.0',
  apiVersion: '0.1.0',
  entitlements: [],
  capabilities: [
    {
      id: 'author.edit',
      ownerPlugin: 'author',
      minimumHostApiVersion: '0.1.0',
      displayName: 'Edit',
      description: 'Edit a repository',
      appliesToContentTypes: [contentType],
      entryPoints: [
        {
          id: 'author.edit.entity',
          kind: 'entity-action',
          surface: 'entity-page',
          label: 'Edit',
          appliesToContentTypes: [contentType],
          requiredPermission: createPermission({
            name: 'author.edit',
            attributes: { action: 'update' },
          }),
          launches: { type: 'workflow', workflowId: 'author.edit' },
        },
        {
          id: 'author.edit.catalog',
          kind: 'catalog-item-action',
          surface: 'catalog-item',
          label: 'Edit catalog item',
          appliesToContentTypes: [contentType],
          requiredPermission: createPermission({
            name: 'author.edit',
            attributes: { action: 'update' },
          }),
          launches: { type: 'workflow', workflowId: 'author.edit' },
        },
      ],
    },
  ],
};
const action: EntityActionDescriptor = {
  manifest,
  capabilityId: 'author.edit',
  entryPointId: 'author.edit.entity',
  attachment: 'entity.actions',
  icon: () => <svg data-testid="workflow-icon" aria-hidden="true" />,
};

function ActionMenu() {
  const native = useNativeEntityPage(context.entity, contentType, () => {});
  return native ? <NativeEntityActionMenu contributions={native} /> : null;
}

function EntitySurface() {
  const provider = useApiHolder().get(portalContributionsApiRef);
  return (
    <PortalEntitySurface
      tabs={provider?.tabs ?? []}
      actions={provider?.actions ?? []}
      context={context}
    />
  );
}

const operationAction: EntityActionDescriptor = {
  ...action,
  entryPointId: 'author.check.entity',
  manifest: {
    ...manifest,
    capabilities: [
      {
        ...manifest.capabilities[0],
        entryPoints: [
          {
            ...manifest.capabilities[0].entryPoints[0],
            id: 'author.check.entity',
            label: 'Check',
            launches: { type: 'operation', operationId: 'author.check' },
          },
        ],
      },
    ],
  },
};

function Destination() {
  const { entityRef } = useParams();
  const { search } = useLocation();
  return (
    <div>
      Editing {entityRef}, return {new URLSearchParams(search).get('returnTo')}
    </div>
  );
}
async function renderWorkflow(
  options: {
    contributor?: boolean;
    page?: boolean;
    denied?: boolean;
    deferEligibility?: boolean;
    operation?: boolean;
    entityAction?: boolean;
  } = {},
) {
  let finishEligibility: () => void = () => {};
  const gate = options.deferEligibility
    ? new Promise<void>(resolve => {
        finishEligibility = resolve;
      })
    : Promise.resolve();
  const authorize = jest.fn(async () => {
    await gate;
    return {
      result: options.denied ? AuthorizeResult.DENY : AuthorizeResult.ALLOW,
    };
  });
  const rendered = renderTestApp({
    initialRouteEntries: ['/browse?filter=owned#definitions'],
    apis: [
      [permissionApiRef, { authorize }],
      [
        portalOperationsApiRef,
        { execute: jest.fn(async () => ({ result: {} })) },
      ],
    ],
    features: [
      createFrontendPlugin({
        pluginId: 'portal',
        extensions: [
          createPortalContributionProvider(),
          PageBlueprint.make({
            params: {
              path: '/browse',
              loader: async () =>
                compatWrapper(
                  <>
                    <ActionMenu />
                    <p>Browse surfaces mounted</p>
                    <EntitySurface />
                    <NativeCatalogItemActions
                      entity={context.entity}
                      contentType={contentType}
                    />
                  </>,
                ),
            },
          }),
        ],
      }),
      ...(options.contributor === false
        ? []
        : [
            createFrontendPlugin({
              pluginId: 'author',
              routes: { edit: routeRef },
              extensions: [
                EntityWorkflowBlueprint.make({
                  params: { workflowId: workflow.workflowId, routeRef },
                }),
                ...(options.entityAction === false
                  ? []
                  : [EntityActionBlueprint.make({ params: action })]),
                ...(options.operation
                  ? [
                      EntityActionBlueprint.make({
                        name: 'check',
                        params: operationAction,
                      }),
                    ]
                  : []),
                CatalogItemActionBlueprint.make({
                  params: {
                    manifest,
                    capabilityId: 'author.edit',
                    entryPointId: 'author.edit.catalog',
                    attachment: 'catalog.item.actions',
                  },
                }),
                ...(options.page === false
                  ? []
                  : [
                      PageBlueprint.make({
                        params: {
                          path: '/author/:entityRef',
                          routeRef,
                          loader: async () => compatWrapper(<Destination />),
                        },
                      }),
                    ]),
              ],
            }),
          ]),
    ],
  });
  return { ...rendered, authorize, finishEligibility };
}

describe('entity workflow contracts', () => {
  it('accepts owned registrations, rejects duplicates and foreign ownership', () => {
    expect(collectEntityWorkflows([workflow])).toEqual([workflow]);
    expect(collectEntityWorkflows([workflow, workflow])).toEqual([]);
    expect(
      collectEntityWorkflows([{ ...workflow, ownerPlugin: 'other' }]),
    ).toEqual([]);
    expect(collectEntityActions([action], '0.1.0', [workflow])).toEqual([
      action,
    ]);
    expect(collectEntityActions([action])).toEqual([]);
    expect(
      collectEntityActions([action], '0.1.0', [
        { ...workflow, ownerPlugin: 'other' },
      ]),
    ).toEqual([]);
    expect(
      collectEntityActions(
        [{ ...action, completion: 'subject-removed' }],
        '0.1.0',
        [workflow],
      ),
    ).toEqual([]);
  });
  it('does not let a foreign or malformed descriptor suppress the valid owner', () => {
    expect(
      collectEntityWorkflows([workflow, { ...workflow, ownerPlugin: 'other' }]),
    ).toEqual([workflow]);
    expect(
      collectEntityWorkflows([
        workflow,
        {
          ...workflow,
          routeRef: undefined,
        } as unknown as EntityWorkflowDescriptor,
      ]),
    ).toEqual([workflow]);
  });
  it.each([
    'https://evil.example/',
    '//evil.example',
    '/\\evil.example',
    '/%2fevil.example',
    '/%5cevil.example',
    '/bad\npath',
    '/%0apath',
    'relative',
  ])('rejects unsafe return destination %s', value =>
    expect(resolveEntityWorkflowReturnPath(value)).toBeUndefined(),
  );
  it.each([
    '/browse?filter=team%5Cbuild#definitions',
    '/browse?query=line%0Abreak#section%5Cname',
    '/browse?next=https%3A%2F%2Fexample.com#encoded%20fragment',
  ])('preserves encoded query and fragment data in %s', value =>
    expect(resolveEntityWorkflowReturnPath(value)).toBe(value),
  );
  it('preserves internal paths, query and fragment', () =>
    expect(
      resolveEntityWorkflowReturnPath('/content/definitions?owned=true#saved'),
    ).toBe('/content/definitions?owned=true#saved'));
  it('renders contributor-owned workflow icons through the real native action menu', async () => {
    await renderWorkflow();
    fireEvent.click(await screen.findByRole('button', { name: 'Actions' }));
    const edit = await screen.findByRole('menuitem', { name: 'Edit' });
    expect(
      edit.querySelector('[data-testid="workflow-icon"]'),
    ).toBeInTheDocument();
    fireEvent.click(edit);
    expect(
      await screen.findByText(
        'Editing component:team-a/same-name, return /browse?filter=owned#definitions',
      ),
    ).toBeInTheDocument();
  });
  it.each(['Edit', 'Edit catalog item'])(
    'launches %s with exact namespace and return context through the provider',
    async label => {
      await renderWorkflow();
      const link = await screen.findByRole(
        label === 'Edit' ? 'link' : 'menuitem',
        { name: label },
      );
      fireEvent.click(link);
      expect(
        await screen.findByText(
          'Editing component:team-a/same-name, return /browse?filter=owned#definitions',
        ),
      ).toBeInTheDocument();
    },
  );
  it.each([{ contributor: false }, { page: false }, { denied: true }])(
    'hides unavailable workflow actions after eligibility settles %j',
    async options => {
      const { authorize, finishEligibility } = await renderWorkflow({
        ...options,
        deferEligibility: true,
      });
      await screen.findByText('Browse surfaces mounted');
      await waitFor(() =>
        expect(authorize.mock.calls.length).toBeGreaterThanOrEqual(
          options.contributor === false ? 0 : 1,
        ),
      );
      await act(async () => {
        finishEligibility();
      });
      expect(
        screen.queryByRole('link', { name: 'Edit' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: 'Edit catalog item' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: 'Actions' }),
      ).not.toBeInTheDocument();
    },
  );

  it('does not bypass registration when the entity action is absent from the provider', async () => {
    await renderWorkflow({ entityAction: false });
    await screen.findByRole('menuitem', { name: 'Edit catalog item' });
    expect(
      screen.queryByRole('link', { name: 'Edit' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Actions' }),
    ).not.toBeInTheDocument();
  });

  it('keeps a standalone menu available for an operation when the workflow page is disabled', async () => {
    await renderWorkflow({ page: false, operation: true });
    fireEvent.click(await screen.findByRole('button', { name: 'Actions' }));
    expect(
      await screen.findByRole('menuitem', { name: 'Check' }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: 'Edit' }),
    ).not.toBeInTheDocument();
  });
});
