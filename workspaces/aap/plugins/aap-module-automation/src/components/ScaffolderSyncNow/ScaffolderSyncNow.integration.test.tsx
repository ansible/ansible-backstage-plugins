import '@testing-library/jest-dom';
import {
  portalSyncContributorsApiRef,
  syncContributorDataRef,
} from '@ansible/portal-extension-api/unified-sync';
import {
  ApiBlueprint,
  AppRootElementBlueprint,
  createExtensionInput,
  createFrontendPlugin,
  discoveryApiRef,
  fetchApiRef,
  toastApiRef,
  useApi,
} from '@backstage/frontend-plugin-api';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import {
  catalogApiRef,
  entityRouteRef,
  MockStarredEntitiesApi,
  starredEntitiesApiRef,
} from '@backstage/plugin-catalog-react';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import {
  act,
  fireEvent,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import aapModuleAutomation from '../../alpha';
import { TemplatesSyncTestEntry } from './TemplatesSync.test-utils';
import { useRefreshControllerTemplateAccess } from '../../scaffolder/ControllerTemplateAccess';

jest.mock('@ansible/portal-plugin-sdk', () => ({
  ...jest.requireActual('@ansible/portal-plugin-sdk'),
  useIsSuperuser: () => ({ isSuperuser: true, loading: false }),
}));
jest.mock('../../scaffolder/ControllerTemplateAccess', () => ({
  ...jest.requireActual('../../scaffolder/ControllerTemplateAccess'),
  useRefreshControllerTemplateAccess: jest.fn(),
}));

function SyncTestEntry() {
  const { contributors } = useApi(portalSyncContributorsApiRef);
  const [Contributor] = contributors;
  return Contributor ? (
    <TemplatesSyncTestEntry contributor={Contributor} />
  ) : null;
}

const syncHost = createFrontendPlugin({
  pluginId: 'portal-rhdh',
  extensions: [
    ApiBlueprint.makeWithOverrides({
      name: 'sync-resources',
      inputs: { sections: createExtensionInput([syncContributorDataRef]) },
      factory(originalFactory, { inputs }) {
        return originalFactory(define =>
          define({
            api: portalSyncContributorsApiRef,
            deps: {},
            factory: () => ({
              contributors: inputs.sections.map(input =>
                input.get(syncContributorDataRef),
              ),
            }),
          }),
        );
      },
    }),
    AppRootElementBlueprint.make({ params: { element: <SyncTestEntry /> } }),
  ],
});

const postToast = jest.fn();
const templatesPath = '/self-service/workflows';
const catalogUrl = 'http://localhost:7007/api/catalog';
const startupWait = { timeout: 15_000 };

jest.setTimeout(30_000);

function template(name: string, title: string) {
  return {
    apiVersion: 'scaffolder.backstage.io/v1beta3',
    kind: 'Template',
    metadata: { name, title },
    spec: { type: 'job-template', owner: 'group:default/team', steps: [] },
  };
}

async function renderTemplates({ failFirstPoll = false } = {}) {
  let pendingRequest: { id: string; type: string } | undefined;
  let failNextRead = false;
  let receiptState = 'pending';
  const existing = template('aap-existing', 'AAP existing template');
  const synced = template('aap-new', 'AAP new template');
  const unrelated = template('external-new', 'External new template');
  const errorApi = mockApis.error({ collect: true });
  const streamEntities = jest.fn(async function* listTemplates() {
    yield receiptState === 'pending'
      ? [existing]
      : [existing, synced, unrelated];
  });
  const fetch = jest.fn(
    async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST') {
        pendingRequest = {
          id: new Headers(init.headers).get('X-Portal-Sync-Request-Id')!,
          type: url.endsWith('/job_templates')
            ? 'jobTemplates'
            : 'orgsUsersTeams',
        };
        failNextRead = failFirstPoll;
        return {
          ok: true,
          json: async () => ({ status: 'sync_started' }),
        } as Response;
      }
      if (url !== `${catalogUrl}/ansible/sync/status/aap`)
        throw new Error(`Unexpected request ${url}`);
      if (failNextRead) {
        failNextRead = false;
        throw new Error('Temporary status failure');
      }
      const provider = (type: string) => ({
        configured: true,
        syncInProgress:
          pendingRequest?.type === type && receiptState === 'pending',
        operations:
          pendingRequest?.type === type
            ? {
                [pendingRequest.id]: {
                  state: receiptState,
                  executionId: 'manual-execution',
                },
              }
            : {},
      });
      return {
        ok: true,
        json: async () => ({
          aap: {
            jobTemplates: provider('jobTemplates'),
            orgsUsersTeams: provider('orgsUsersTeams'),
          },
        }),
      } as Response;
    },
  );

  // The stock Catalog provider writes changed filter values to browser history.
  window.history.replaceState(null, '', templatesPath);
  await renderTestApp({
    features: [scaffolderPlugin, aapModuleAutomation, syncHost],
    initialRouteEntries: [templatesPath],
    mountedRoutes: { '/catalog/:namespace/:kind/:name': entityRouteRef },
    config: {
      app: {
        extensions: [
          { 'page:scaffolder': { config: { path: '/self-service' } } },
          {
            'sub-page:scaffolder/templates': { config: { path: 'workflows' } },
          },
        ],
      },
    },
    apis: [
      mockApis.permission(),
      [
        catalogApiRef,
        {
          streamEntities,
          queryEntities: async () => ({
            items: [],
            totalItems: 0,
            pageInfo: {},
          }),
          getEntityFacets: async () => ({ facets: {} }),
        },
      ],
      [starredEntitiesApiRef, new MockStarredEntitiesApi()],
      [discoveryApiRef, { getBaseUrl: async () => catalogUrl }],
      errorApi,
      [fetchApiRef, { fetch }],
      [toastApiRef, { post: postToast }],
    ],
  });

  await waitFor(
    () => expect(screen.getByText('AAP existing template')).toBeVisible(),
    startupWait,
  );
  return {
    complete: (state: 'success' | 'failure') => {
      receiptState = state;
    },
    streamEntities,
    errorApi,
  };
}

async function startSync(source: string) {
  const button = await screen.findByRole(
    'button',
    { name: /^Sync resources(?: Loading)?$/ },
    startupWait,
  );
  await waitFor(() =>
    expect(button).not.toHaveAttribute('aria-disabled', 'true'),
  );
  act(() => button.focus());
  fireEvent.click(button);
  const dialog = within(await screen.findByRole('dialog'));
  fireEvent.click(
    dialog.getByRole('button', { name: 'Expand Software Templates' }),
  );
  fireEvent.click(dialog.getByRole('checkbox', { name: new RegExp(source) }));
  // Switch clocks after the app and dialog have rendered.
  jest.useFakeTimers();
  fireEvent.click(dialog.getByRole('button', { name: 'Start sync' }));
  return button;
}

let scrollTo: jest.SpyInstance;
beforeAll(() => {
  scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
});
afterAll(() => scrollTo.mockRestore());
afterEach(() => {
  postToast.mockClear();
  jest.mocked(useRefreshControllerTemplateAccess).mockReset();
  window.history.replaceState(null, '', '/');
  jest.useRealTimers();
});

it.each([
  ['normal polling', false],
  ['recovery after a status failure', true],
] as const)(
  'refreshes the native Templates list after %s and preserves the active search',
  async (_scenario, failFirstPoll) => {
    const { complete, errorApi } = await renderTemplates({ failFirstPoll });
    fireEvent.change(screen.getByPlaceholderText('Search'), {
      target: { value: 'AAP' },
    });
    await waitFor(() =>
      expect(
        new URLSearchParams(window.location.search).get('filters[text]'),
      ).toBe('AAP'),
    );

    const button = await startSync('Job Templates');
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(errorApi.getErrors().map(({ error }) => error.message)).toEqual(
      failFirstPoll ? ['Temporary status failure'] : [],
    );
    expect(screen.queryByText('AAP new template')).not.toBeInTheDocument();

    complete('success');
    await act(async () => jest.advanceTimersByTimeAsync(2000));
    expect(await screen.findByText('AAP new template')).toBeVisible();
    expect(screen.getByPlaceholderText('Search')).toHaveValue('AAP');
    await waitFor(() =>
      expect(
        screen.queryByText('External new template'),
      ).not.toBeInTheDocument(),
    );
    expect(button).toHaveFocus();
  },
);

it('refreshes the native list after refreshing the user’s Controller access', async () => {
  let finishAccessRefresh!: () => void;
  const accessRefresh = new Promise<void>(resolve => {
    finishAccessRefresh = resolve;
  });
  jest
    .mocked(useRefreshControllerTemplateAccess)
    .mockReturnValue(() => accessRefresh);
  const { complete } = await renderTemplates();
  await startSync('Job Templates');
  complete('success');
  await act(async () => jest.advanceTimersByTimeAsync(2000));
  await act(async () => jest.advanceTimersByTimeAsync(500));

  expect(postToast).toHaveBeenCalledWith(
    expect.objectContaining({
      description: 'Job Templates synced successfully.',
    }),
  );
  expect(screen.queryByText('AAP new template')).not.toBeInTheDocument();

  await act(async () => finishAccessRefresh());
  expect(await screen.findByText('AAP new template')).toBeVisible();
});

it.each([
  [
    'an organization sync succeeds',
    'Organizations, Users, and Teams',
    'success',
  ],
  ['a job-template sync fails', 'Job Templates', 'failure'],
] as const)(
  'leaves the native Templates list alone when %s',
  async (_scenario, source, result) => {
    const { complete, streamEntities } = await renderTemplates();
    const button = await startSync(source);
    await act(async () => jest.advanceTimersByTimeAsync(1500));
    const listReads = streamEntities.mock.calls.length;

    complete(result);
    await act(async () => jest.advanceTimersByTimeAsync(2000));
    expect(button).not.toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByText('AAP new template')).not.toBeInTheDocument();
    expect(streamEntities).toHaveBeenCalledTimes(listReads);
  },
);
