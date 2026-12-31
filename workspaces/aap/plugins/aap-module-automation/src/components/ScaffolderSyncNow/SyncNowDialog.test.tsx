import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SyncNowDialog } from '@ansible/portal-plugin-sdk/sync-resources';

describe('SyncNowDialog', () => {
  it('selects only available sources and supports a mixed group selection', () => {
    const onConfirm = jest.fn();
    render(
      <SyncNowDialog
        open
        groups={[
          {
            value: 'templates',
            label: 'Software Templates',
            children: [
              { value: 'jobs', label: 'Job Templates', lastSyncTime: null },
              { value: 'users', label: 'Users', lastSyncTime: null },
            ],
          },
          { value: 'collections', label: 'Collections', children: [] },
        ]}
        onCancel={jest.fn()}
        onConfirm={onConfirm}
      />,
    );
    const dialog = within(
      screen.getByRole('dialog', { name: 'Sync Resources' }),
    );
    const start = dialog.getByRole('button', { name: 'Start sync' });
    expect(start).toBeDisabled();
    expect(
      dialog.getByRole('checkbox', { name: 'Collections' }),
    ).toBeDisabled();
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Select all' }));
    fireEvent.click(
      dialog.getByRole('button', { name: 'Expand Software Templates' }),
    );
    fireEvent.click(dialog.getByRole('checkbox', { name: 'Job Templates' }));
    expect(
      dialog.getByRole('checkbox', { name: 'Software Templates' }),
    ).toBePartiallyChecked();
    fireEvent.click(start);
    expect(onConfirm).toHaveBeenCalledWith(['users']);
  });
});
