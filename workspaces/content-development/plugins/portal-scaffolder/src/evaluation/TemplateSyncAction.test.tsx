import '@testing-library/jest-dom';
import { fireEvent, screen, render } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import { discoveryApiRef, fetchApiRef } from '@backstage/core-plugin-api';
import { useIsSuperuser } from '@ansible/portal-plugin-sdk';
import { TemplateSyncAction } from './TemplateSyncAction';

jest.mock('@ansible/portal-plugin-sdk', () => ({ useIsSuperuser: jest.fn() }));
const superuser = useIsSuperuser as jest.Mock;

async function renderAction(fetch: jest.Mock) {
  return render(
    <TestApiProvider
      apis={[
        [discoveryApiRef, { getBaseUrl: async () => 'http://catalog.test' }],
        [fetchApiRef, { fetch }],
      ]}
    >
      <TemplateSyncAction />
    </TestApiProvider>,
  );
}

beforeEach(() =>
  superuser.mockReturnValue({ isSuperuser: true, loading: false }),
);

it('does not offer an enabled sync action to a non-superuser', async () => {
  superuser.mockReturnValue({ isSuperuser: false, loading: false });
  const fetch = jest.fn();
  await renderAction(fetch);
  expect(screen.getByRole('button', { name: 'Sync' })).toBeDisabled();
  expect(fetch).not.toHaveBeenCalled();
});

it('opens and cancels without requesting a synchronization', async () => {
  const fetch = jest.fn();
  await renderAction(fetch);
  fireEvent.click(screen.getByRole('button', { name: 'Sync' }));
  expect(
    await screen.findByRole('dialog', { name: 'AAP synchronization options' }),
  ).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(fetch).not.toHaveBeenCalled();
});

it('requests the selected template sync and reports acceptance rather than completion', async () => {
  const fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ status: 'sync_started' }),
  });
  await renderAction(fetch);
  fireEvent.click(screen.getByRole('button', { name: 'Sync' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Start sync' }));
  expect(
    await screen.findByText(/does not confirm completion/),
  ).toBeInTheDocument();
  expect(fetch).toHaveBeenCalledTimes(1);
  expect(fetch).toHaveBeenCalledWith(
    'http://catalog.test/ansible/sync/from-aap/job_templates',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    },
  );
});
