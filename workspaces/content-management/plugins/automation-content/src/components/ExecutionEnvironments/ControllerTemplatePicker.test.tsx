import { fireEvent, screen } from '@testing-library/react';
import { renderTestApp } from '@backstage/frontend-test-utils';
import {
  createFrontendPlugin,
  createRouteRef,
  PageBlueprint,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { useLocation } from 'react-router-dom';
import automationContent from '../../alpha';
import { controllerTemplateHref } from './controllerTemplateHref';

function Wizard() {
  const { pathname, search, state } = useLocation();
  return (
    <div data-testid="wizard">
      {JSON.stringify({ pathname, search, state })}
    </div>
  );
}

const selectedTemplate = createRouteRef({
  params: ['namespace', 'templateName'],
});
const root = createRouteRef();
const scaffolder = createFrontendPlugin({
  pluginId: 'scaffolder',
  routes: { root, selectedTemplate },
  extensions: [
    PageBlueprint.make({
      params: { path: '/workflows', routeRef: root, title: 'Workflows' },
    }),
    SubPageBlueprint.make({
      name: 'templates',
      attachTo: { id: 'page:scaffolder', input: 'pages' },
      params: {
        path: 'templates',
        title: 'Templates',
        loader: async () => <div>Templates</div>,
      },
    }),
    PageBlueprint.make({
      name: 'wizard',
      params: {
        path: '/workflows/templates/:namespace/:templateName',
        routeRef: selectedTemplate,
        title: 'Wizard',
        loader: async () => <Wizard />,
      },
    }),
  ],
});

it('looks up visible Controller templates and opens the configured native wizard with the image', async () => {
  const image = 'hub/team/image:stable';
  const getEntities = jest.fn(async () => ({
    items: [
      {
        apiVersion: 'scaffolder.backstage.io/v1beta3',
        kind: 'Template',
        metadata: {
          name: 'use-ee',
          namespace: 'automation',
          title: 'Register in Controller',
        },
      },
    ],
  }));
  await renderTestApp({
    features: [automationContent, scaffolder],
    initialRouteEntries: [
      controllerTemplateHref(
        '/content/ee/use-in-controller',
        'hub',
        'team/image',
        image,
      ),
    ],
    apis: [[catalogApiRef, { getEntities }]],
  });
  const link = await screen.findByRole(
    'link',
    { name: 'Register in Controller' },
    { timeout: 10_000 },
  );
  const href = new URL(link.getAttribute('href')!, 'https://portal.example');
  expect(href.pathname).toBe('/workflows/templates/automation/use-ee');
  expect(href.searchParams.get('formData')).toBe(
    JSON.stringify({ name: 'image', image }),
  );
  fireEvent.click(link);
  expect(getEntities).toHaveBeenCalledWith({
    filter: { kind: 'template', 'metadata.tags': 'use-in-controller' },
  });
  const destination = JSON.parse(
    (await screen.findByTestId('wizard')).textContent!,
  );
  expect(destination).toMatchObject({
    pathname: '/workflows/templates/automation/use-ee',
    state: {
      controllerRepository: { registry: 'hub', repository: 'team/image' },
    },
  });
  expect(new URLSearchParams(destination.search).get('formData')).toBe(
    JSON.stringify({ name: 'image', image }),
  );
}, 20_000);

it('does not offer Controller templates when the native Templates subpage is disabled', async () => {
  const getEntities = jest.fn();
  await renderTestApp({
    features: [automationContent, scaffolder],
    config: {
      app: { extensions: [{ 'sub-page:scaffolder/templates': false }] },
    },
    initialRouteEntries: [
      controllerTemplateHref(
        '/content/ee/use-in-controller',
        'hub',
        'team/image',
        'hub/team/image:stable',
      ),
    ],
    apis: [[catalogApiRef, { getEntities }]],
  });
  expect(await screen.findByText(/page not found/i)).toBeInTheDocument();
  expect(getEntities).not.toHaveBeenCalled();
}, 20_000);
