import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
} from '@backstage/frontend-plugin-api';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { createPortalTemplateUnregisterModule } from './index';

const nativePageWait = { timeout: 30_000 };
jest.setTimeout(90_000);

// React Aria uses CSS.escape when moving focus, which JSDOM does not expose.
const cssDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'CSS');
const styleAppendDescriptor = Object.getOwnPropertyDescriptor(
  HTMLStyleElement.prototype,
  'appendChild',
);
const appendStyleChild = HTMLStyleElement.prototype.appendChild;
beforeAll(() => {
  if (!globalThis.CSS?.escape) {
    Object.defineProperty(globalThis, 'CSS', {
      configurable: true,
      value: { escape: (value: string) => value.replace(/[^\w-]/g, '\\$&') },
    });
  }
  // Backstage injects styles that JSDOM cannot parse. This suite exercises
  // navigation and permissions, so skip injected stylesheet text in the fixture.
  HTMLStyleElement.prototype.appendChild = function appendStyleText<
    T extends Node,
  >(child: T): T {
    if (child.nodeType === Node.TEXT_NODE) return child;
    appendStyleChild.call(this, child);
    return child;
  };
});
afterAll(() => {
  if (cssDescriptor) Object.defineProperty(globalThis, 'CSS', cssDescriptor);
  else Reflect.deleteProperty(globalThis, 'CSS');
  if (styleAppendDescriptor) {
    Object.defineProperty(
      HTMLStyleElement.prototype,
      'appendChild',
      styleAppendDescriptor,
    );
  } else {
    Reflect.deleteProperty(HTMLStyleElement.prototype, 'appendChild');
  }
});

const template = {
  apiVersion: 'scaffolder.backstage.io/v1beta3',
  kind: 'Template',
  metadata: { name: 'example', title: 'Example template', uid: 'template-uid' },
  spec: { type: 'service', owner: 'group:default/platform' },
};
const component = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'example',
    title: 'Example component',
    uid: 'component-uid',
  },
  spec: {
    type: 'service',
    owner: 'group:default/platform',
    lifecycle: 'experimental',
  },
};
const deniedTemplate = {
  ...template,
  metadata: { name: 'denied', title: 'Protected template', uid: 'denied-uid' },
};
const returnRoute = createRouteRef();
const catalogReturn = createFrontendPlugin({
  pluginId: 'catalog-return',
  routes: { index: returnRoute },
  extensions: [
    PageBlueprint.make({
      params: {
        path: '/catalog-return',
        routeRef: returnRoute,
        loader: async () => <div>Catalog return page</div>,
      },
    }),
  ],
});

async function renderCatalog(path: string) {
  const removeEntityByUid = jest.fn(async () => {});
  await renderTestApp({
    features: [
      catalogPlugin,
      scaffolderPlugin,
      catalogReturn,
      createPortalTemplateUnregisterModule(catalogPlugin),
    ],
    initialRouteEntries: [path],
    config: {
      app: {
        baseUrl: 'http://localhost:3000',
        routes: {
          bindings: { 'catalog.unregisterRedirect': 'catalog-return.index' },
        },
        extensions: [
          { 'sub-page:scaffolder/templates': { config: { path: '/library' } } },
        ],
      },
      backend: { baseUrl: 'http://localhost:7007' },
    },
    apis: [
      mockApis.permission({
        authorize: ({ permission, resourceRef }) =>
          permission.name === 'catalog.entity.delete' &&
          resourceRef === 'template:default/denied'
            ? 'DENY'
            : 'ALLOW',
      }),
      [
        catalogApiRef,
        {
          getEntities: async () => ({ items: [template, deniedTemplate] }),
          getEntitiesByRefs: async () => ({ items: [] }),
          getEntityFacets: async () => ({ facets: {} }),
          getEntityAncestors: async ({ entityRef }) => ({
            rootEntityRef: entityRef,
            items: [],
          }),
          getEntityByRef: async ref =>
            [template, component, deniedTemplate].find(
              entity =>
                typeof ref !== 'string' &&
                entity.kind.toLowerCase() === ref.kind &&
                entity.metadata.name === ref.name,
            ),
          getLocationByRef: async () => undefined,
          removeEntityByUid,
          async *streamEntities() {
            yield [template, deniedTemplate];
          },
        },
      ],
    ],
  });
  return removeEntityByUid;
}

async function openUnregisterMenu() {
  fireEvent.click(
    await screen.findByRole('button', { name: 'More actions' }, nativePageWait),
  );
  return screen.findByRole(
    'menuitem',
    { name: 'Unregister entity' },
    nativePageWait,
  );
}

async function deleteEntity() {
  await openUnregisterMenu();
  const action = await waitFor(() => {
    const item = screen.getByRole('menuitem', { name: 'Unregister entity' });
    expect(item.getAttribute('aria-disabled')).toBeNull();
    return item;
  }, nativePageWait);
  fireEvent.click(action);
  const dialog = await screen.findByRole('dialog', {}, nativePageWait);
  const confirm = await within(dialog).findByRole(
    'button',
    { name: 'Delete Entity' },
    nativePageWait,
  );
  fireEvent.click(confirm);
}

it('links the template card to native Catalog entity details', async () => {
  await renderCatalog('/create/library');
  const details = await screen.findAllByRole(
    'button',
    {
      name: 'Show template entity details',
    },
    nativePageWait,
  );
  const detailLink = within(details[0]).getByRole('link');
  expect(detailLink.getAttribute('href')).toBe(
    '/catalog/default/template/example',
  );
});

it('returns to the configured Templates list after unregistering a Template from Catalog', async () => {
  const removeEntityByUid = await renderCatalog(
    '/catalog/default/template/example',
  );
  await deleteEntity();
  expect(
    await screen.findAllByRole(
      'button',
      {
        name: 'Show template entity details',
      },
      nativePageWait,
    ),
  ).toHaveLength(2);
  expect(removeEntityByUid).toHaveBeenCalledWith('template-uid');
});

it('keeps the host Catalog unregister destination for a Component', async () => {
  const removeEntityByUid = await renderCatalog(
    '/catalog/default/component/example',
  );
  await deleteEntity();
  expect(
    await screen.findByText('Catalog return page', {}, nativePageWait),
  ).toBeTruthy();
  expect(removeEntityByUid).toHaveBeenCalledWith('component-uid');
});

it('keeps a Template unregister action disabled when catalog.entity.delete is denied', async () => {
  const removeEntityByUid = await renderCatalog(
    '/catalog/default/template/denied',
  );
  const action = await openUnregisterMenu();
  expect(action.getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(action);
  expect(screen.queryByRole('button', { name: 'Delete Entity' })).toBeNull();
  expect(removeEntityByUid).not.toHaveBeenCalled();
});
