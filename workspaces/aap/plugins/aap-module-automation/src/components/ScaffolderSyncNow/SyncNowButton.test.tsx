import '@testing-library/jest-dom';
import userEvent from '@testing-library/user-event';
import { createTheme, ThemeProvider } from '@mui/material/styles';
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
  await userEvent.tab();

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
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await userEvent.tab();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(message);
  },
);

it('keeps an unavailable action focusable for its explanation but blocks pointer and keyboard activation', async () => {
  const onClick = jest.fn();
  const user = userEvent.setup();
  render(
    <SyncNowButton
      onClick={onClick}
      disabled
      disabledReason="Permission denied"
    />,
  );
  await user.tab();
  expect(screen.getByRole('button', { name: 'Sync Now' })).toHaveFocus();
  await user.keyboard('{Enter} ');
  await user.click(screen.getByRole('button', { name: 'Sync Now' }));
  expect(onClick).not.toHaveBeenCalled();
});

it('updates an open tooltip surface when the host switches themes', async () => {
  const content = (
    <SyncNowButton onClick={jest.fn()} lastSyncTimes={lastSyncTimes} />
  );
  const dark = createTheme({
    palette: { mode: 'dark', background: { paper: '#292929' } },
  });
  const light = createTheme({
    palette: { mode: 'light', background: { paper: '#ffffff' } },
  });
  const { rerender } = render(
    <ThemeProvider theme={dark}>{content}</ThemeProvider>,
  );
  await userEvent.tab();
  await screen.findByRole('tooltip');
  const surface = () =>
    screen.getByText('Last synced').closest('.MuiTooltip-tooltip');
  expect(surface()).toHaveStyle({ backgroundColor: '#292929' });
  rerender(<ThemeProvider theme={light}>{content}</ThemeProvider>);
  expect(surface()).toHaveStyle({ backgroundColor: '#ffffff' });
  rerender(<ThemeProvider theme={dark}>{content}</ThemeProvider>);
  expect(surface()).toHaveStyle({ backgroundColor: '#292929' });
});

it('opens sync details on pointer hover as well as keyboard focus', async () => {
  render(<SyncNowButton onClick={jest.fn()} lastSyncTimes={lastSyncTimes} />);
  await userEvent.hover(screen.getByRole('button', { name: 'Sync Now' }));
  expect(await screen.findByRole('tooltip')).toHaveTextContent('Last synced');
});
