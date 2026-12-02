import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { SyncNowButton } from './SyncNowButton';

const lastSyncTimes = [
  { label: 'Job Templates', time: '2026-11-30T11:00:00Z' },
  { label: 'Organizations, Users, and Teams', time: null },
];

it('shows the last sync details for providers with a timestamp', async () => {
  const onClick = jest.fn();
  render(<SyncNowButton onClick={onClick} lastSyncTimes={lastSyncTimes} />);
  const button = screen.getByRole('button', { name: 'Sync Now' });
  fireEvent.mouseOver(button.parentElement!);

  const tooltip = within(await screen.findByRole('tooltip'));
  expect(tooltip.getByText('Last synced')).toBeVisible();
  expect(tooltip.getByText('Job Templates')).toBeVisible();
  expect(tooltip.queryByText('Organizations, Users, and Teams')).toBeNull();

  fireEvent.click(button);
  expect(onClick).toHaveBeenCalledTimes(1);
});

it.each([
  [true, 'Checking permissions...'],
  [false, 'Sync in progress...'],
])(
  'explains why the button is disabled when checking permission is %s',
  async (checkingPermission, message) => {
    render(
      <SyncNowButton
        onClick={jest.fn()}
        disabled
        checkingPermission={checkingPermission}
        disabledReason="Sync in progress..."
        lastSyncTimes={lastSyncTimes}
      />,
    );
    const button = screen.getByRole('button', { name: 'Sync Now' });
    expect(button).toBeDisabled();
    fireEvent.mouseOver(button.parentElement!);
    expect(await screen.findByRole('tooltip')).toHaveTextContent(message);
  },
);
