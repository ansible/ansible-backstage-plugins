import { fireEvent, screen } from '@testing-library/react';
import { compatWrapper } from '@backstage/core-compat-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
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
  type PluginManifest,
} from '@ansible/portal-extension-api';
import {
  CatalogItemActionBlueprint,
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
  options: { contributor?: boolean; page?: boolean; denied?: boolean } = {},
) {
  return renderTestApp({
    initialRouteEntries: ['/browse?filter=owned#definitions'],
    apis: [
      mockApis.permission({
        authorize: () =>
          options.denied ? AuthorizeResult.DENY : AuthorizeResult.ALLOW,
      }),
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
                    <PortalEntitySurface
                      tabs={[]}
                      actions={[action]}
                      context={context}
                    />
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
                EntityActionBlueprint.make({ params: action }),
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
        label === 'Edit' ? 'button' : 'menuitem',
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
    'hides unavailable workflow actions %j',
    async options => {
      await renderWorkflow(options);
      expect(
        screen.queryByRole('button', { name: 'Edit' }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole('menuitem', { name: 'Edit catalog item' }),
      ).not.toBeInTheDocument();
    },
  );
});
