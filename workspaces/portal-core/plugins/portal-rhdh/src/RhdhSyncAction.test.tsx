import '@testing-library/jest-dom';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { TestApiProvider } from '@backstage/test-utils';
import {
  portalSyncContributorsApiRef,
  type PortalSyncSection,
  type PortalSyncContributorProps,
} from '@ansible/portal-extension-api/unified-sync';
import { RhdhSyncAction } from './RhdhSyncAction';

function show(...sections: (PortalSyncSection | undefined)[]) {
  const contributors = sections.map(
    section =>
      function Contributor({ children }: PortalSyncContributorProps) {
        return <>{children(section)}</>;
      },
  );
  render(
    <TestApiProvider apis={[[portalSyncContributorsApiRef, { contributors }]]}>
      <RhdhSyncAction />
    </TestApiProvider>,
  );
}
const click = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name }));
const checkbox = (name: string) => screen.getByRole('checkbox', { name });
function submitAll() {
  click('Sync resources');
  fireEvent.click(checkbox('Select all'));
  click('Start sync');
}
const group = (label: string, key: string) => ({
  label,
  value: key,
  children: [
    {
      label: `${label} target`,
      value: 'shared',
      selectionKey: key,
      lastSyncTime: null,
    },
  ],
});
const refresh = async () => {};
function registries() {
  return {
    refresh,
    keepOpenOnRetry: true,
    groups: [
      group('Registries', 'first'),
      {
        label: 'Other',
        value: 'other',
        children: [{ label: 'Successful', value: 'ok', lastSyncTime: null }],
      },
    ],
    start: jest.fn<
      ReturnType<PortalSyncSection['start']>,
      Parameters<PortalSyncSection['start']>
    >(async (ids, report) =>
      ids.forEach(id =>
        report(
          id,
          id === 'shared' ? 'retryable-failure' : 'success',
          'Registry result',
        ),
      ),
    ),
  };
}

it('hides Sync when no plugin contributes a section', () => {
  show(undefined, undefined);
  expect(screen.queryByRole('button', { name: 'Sync resources' })).toBeNull();
});
it('keeps registry retry open and only retries a failed target on request', async () => {
  const ee = registries();
  show(undefined, ee);
  submitAll();
  await screen.findAllByText('Registry result');
  expect(checkbox('Registries')).toBeChecked();
  expect(checkbox('Other')).not.toBeChecked();
  expect(ee.start).toHaveBeenCalledTimes(1);
  click('Start sync');
  expect(ee.start).toHaveBeenLastCalledWith(['shared'], expect.any(Function));
  await waitFor(() =>
    expect(screen.getByRole('button', { name: 'Start sync' })).toBeEnabled(),
  );
});
it('isolates identical IDs across plugins, deduplicates Git and restores only EE failures on manual reopen', async () => {
  const ee = registries();
  const start = jest.fn(async () => {});
  show(
    {
      refresh,
      groups: [group('Collections', 'first'), group('Git', 'second')],
      start,
    },
    undefined,
    ee,
  );
  submitAll();
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(start).toHaveBeenCalledWith(['shared'], expect.any(Function));
  expect(ee.start).toHaveBeenCalledTimes(1);
  click('Sync resources');
  expect(checkbox('Registries')).toBeChecked();
  expect(checkbox('Collections')).not.toBeChecked();
  expect(checkbox('Git')).not.toBeChecked();
  expect(checkbox('Other')).not.toBeChecked();
});

it('shows an enabled but empty EE section on hover and click without allowing a sync', async () => {
  const reason = 'No registries available to sync.';
  show({
    refresh,
    start: jest.fn(),
    groups: [
      {
        label: 'Execution Environments',
        value: 'ee',
        children: [],
        unavailableReason: reason,
      },
    ],
  });
  const button = screen.getByRole('button', { name: 'Sync resources' });
  fireEvent.mouseOver(button);
  expect(await screen.findByRole('tooltip')).toHaveTextContent(reason);
  fireEvent.click(button);
  expect(await screen.findByRole('dialog')).toHaveTextContent(reason);
  expect(screen.getByRole('button', { name: 'Start sync' })).toBeDisabled();
});
