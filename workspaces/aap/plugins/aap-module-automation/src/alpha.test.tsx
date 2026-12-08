import '@testing-library/jest-dom';
import {
  createFrontendPlugin,
  PageBlueprint,
  SubPageBlueprint,
} from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { screen } from '@testing-library/react';
import syncModule from './alpha';

jest.mock('./components/ScaffolderSyncNow/ScaffolderSyncNow', () => ({
  ScaffolderSyncNow: () => <button type="button">Sync Now</button>,
  subscribeToJobTemplateSuccess: () => () => {},
}));

const scaffolder = createFrontendPlugin({
  pluginId: 'scaffolder',
  extensions: [
    PageBlueprint.make({ params: { path: '/create', title: 'Create' } }),
    SubPageBlueprint.make({
      name: 'templates',
      params: {
        path: 'templates',
        title: 'Templates',
        loader: async () => <h2>Template list</h2>,
      },
    }),
    SubPageBlueprint.make({
      name: 'tasks',
      params: {
        path: 'tasks',
        title: 'Tasks',
        loader: async () => <h2>Task list</h2>,
      },
    }),
  ],
});

describe('Scaffolder Sync Now header action', () => {
  it.each([
    ['workflows', '/self-service/workflows?filter=example'],
    ['/workflows', '/self-service/workflows'],
    ['criação', '/self-service/cria%C3%A7%C3%A3o'],
    ['', '/self-service'],
  ])('shows on the configured templates path %j', async (path, url) => {
    await renderTestApp({
      features: [scaffolder, syncModule],
      initialRouteEntries: [url],
      config: {
        backend: { baseUrl: 'http://localhost:7007' },
        app: {
          extensions: [
            { 'page:scaffolder': { config: { path: '/self-service' } } },
            {
              'sub-page:scaffolder/templates': {
                config: { path },
              },
            },
          ],
        },
      },
    });

    expect(
      await screen.findByRole('heading', { name: 'Template list' }),
    ).toBeVisible();
    expect(
      await screen.findByRole('button', { name: 'Sync Now' }),
    ).toBeVisible();
  });

  it.each([
    ['/create/tasks', 'Task list'],
    ['/create/templates/default/example', 'Template list'],
  ])('omits the action on %s', async (path, heading) => {
    await renderTestApp({
      features: [scaffolder, syncModule],
      initialRouteEntries: [path],
    });

    expect(await screen.findByRole('heading', { name: heading })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Sync Now' })).toBeNull();
  });
});
