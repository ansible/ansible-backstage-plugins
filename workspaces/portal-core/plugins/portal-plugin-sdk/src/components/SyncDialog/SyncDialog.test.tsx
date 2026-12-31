import '@testing-library/jest-dom';
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { SyncDialog } from './SyncDialog';

describe('SDK SyncDialog', () => {
  const providers = [
    {
      sourceId: 'one',
      syncInProgress: false,
      scmProvider: 'github',
      hostName: 'github.test',
      organization: 'one',
      lastSyncTime: null,
    },
    {
      sourceId: 'two',
      syncInProgress: false,
      scmProvider: 'github',
      hostName: 'github.test',
      organization: 'two',
      lastSyncTime: null,
    },
    {
      sourceId: 'other',
      syncInProgress: false,
      scmProvider: 'github',
      hostName: 'enterprise.test',
      organization: 'other',
      lastSyncTime: null,
    },
    {
      sourceId: 'gitlab',
      syncInProgress: false,
      scmProvider: 'gitlab',
      hostName: 'gitlab.test',
      lastSyncTime: null,
    },
    {
      sourceId: 'pah',
      syncInProgress: false,
      repository: 'published',
      lastSyncTime: null,
    },
    {
      sourceId: 'custom',
      syncInProgress: false,
      scmProvider: 'custom',
      hostName: 'custom.test',
      lastSyncTime: null,
    },
  ];
  const onClose = jest.fn();
  const onSyncsStarted = jest.fn();
  const showNotification = jest.fn();
  const discovery = { getBaseUrl: jest.fn().mockResolvedValue('/catalog') };
  const post = jest.fn();
  const get = jest.fn();
  const fetchApi = {
    fetch: jest.fn((url: RequestInfo | URL, init?: RequestInit) =>
      init?.method === 'POST' ? post(url, init) : get(url),
    ),
  };

  beforeEach(() => {
    jest.clearAllMocks();
    get.mockResolvedValue({
      ok: true,
      json: async () => ({
        content: { syncInProgress: false, providers },
      }),
    });
    post.mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ status: 'sync_started' }] }),
    });
  });

  const mount = (open = true) =>
    render(
      <TestApiProvider
        apis={[
          [discoveryApiRef, discovery],
          [fetchApiRef, fetchApi],
        ]}
      >
        <SyncDialog
          open={open}
          onClose={onClose}
          onSyncsStarted={onSyncsStarted}
          showNotification={showNotification}
        />
      </TestApiProvider>,
    );
  const dialog = () =>
    within(screen.getByRole('dialog', { name: 'Sync Resources' }));
  const button = (name: string) => dialog().getByRole('button', { name });
  const checkbox = (name: string) => dialog().getByRole('checkbox', { name });
  const loaded = () => dialog().findByRole('checkbox', { name: 'Collections' });
  const submit = () => fireEvent.click(button('Start sync'));

  it('does not load sources while closed', () => {
    mount(false);
    expect(get).not.toHaveBeenCalled();
  });

  it('allows select all and cancel without sending requests', async () => {
    mount();
    await loaded();
    expect(button('Start sync')).toBeDisabled();
    fireEvent.click(checkbox('Select all'));
    expect(button('Start sync')).toBeEnabled();
    fireEvent.click(checkbox('Select all'));
    expect(button('Start sync')).toBeDisabled();
    fireEvent.click(button('Cancel'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps group selection independent and starts a shared Git source once', async () => {
    mount();
    await loaded();
    fireEvent.click(checkbox('Collections'));
    expect(checkbox('Git Repositories')).not.toBeChecked();
    fireEvent.click(checkbox('Git Repositories'));
    expect(checkbox('Collections')).toBeChecked();
    expect(checkbox('Git Repositories')).toBeChecked();
    submit();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(post).toHaveBeenCalledTimes(providers.length);
    expect(post).toHaveBeenCalledWith(
      '/catalog/ansible/sync/from-scm/content',
      expect.objectContaining({
        body: JSON.stringify({
          filters: [
            {
              scmProvider: 'github',
              hostName: 'github.test',
              organization: 'one',
            },
          ],
        }),
      }),
    );
    expect(post).toHaveBeenCalledWith(
      '/catalog/ansible/sync/from-aap/content',
      expect.objectContaining({
        body: JSON.stringify({ filters: [{ repository_name: 'published' }] }),
      }),
    );
    expect(onSyncsStarted).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ sourceId: 'one' }),
        expect.objectContaining({ sourceId: 'pah' }),
      ]),
    );
  });

  it('shows unavailable groups when the host has no sources', async () => {
    get.mockResolvedValue({ ok: false, status: 503 });
    mount();
    await loaded();
    expect(checkbox('Collections')).toBeDisabled();
    expect(button('Start sync')).toBeDisabled();
  });

  it('reports failed starts and tracks the sources that did start', async () => {
    post.mockImplementation(async (url: string) => ({
      ok: !url.includes('from-aap'),
      status: url.includes('from-aap') ? 403 : 202,
      json: async () =>
        url.includes('from-aap')
          ? { error: 'Permission denied' }
          : { results: [{ status: 'sync_started' }] },
    }));
    mount();
    await loaded();
    fireEvent.click(checkbox('Select all'));
    submit();
    await waitFor(() =>
      expect(showNotification).toHaveBeenCalledWith(
        expect.objectContaining({
          description: expect.stringContaining('Permission denied'),
        }),
      ),
    );
    expect(onSyncsStarted).toHaveBeenCalledWith(
      expect.arrayContaining([expect.objectContaining({ sourceId: 'one' })]),
    );
    expect(onSyncsStarted.mock.calls[0][0]).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ sourceId: 'pah' })]),
    );
    expect(onClose).not.toHaveBeenCalled();
  });
});
