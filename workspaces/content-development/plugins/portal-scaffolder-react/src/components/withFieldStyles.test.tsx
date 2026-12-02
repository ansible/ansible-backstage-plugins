import { fireEvent, render, screen, within } from '@testing-library/react';
import { Button, Dialog, Paper, TextField } from '@material-ui/core';
import { useState } from 'react';
import { withFieldStyles } from './withFieldStyles';
import {
  createTheme,
  StylesProvider,
  ThemeProvider,
} from '@material-ui/core/styles';

const ScopedField = withFieldStyles(
  ({ onChange }: { onChange: (value: string) => void }) => {
    const [open, setOpen] = useState(false);
    return (
      <>
        <TextField
          id="field-value"
          label="Field value"
          variant="outlined"
          onChange={event => onChange(event.target.value)}
        />
        <Button onClick={() => setOpen(true)}>Open field dialog</Button>
        <Dialog open={open}>
          <Button>Dialog action</Button>
        </Dialog>
      </>
    );
  },
);

it('isolates field and portal styles from host widgets without changing field values', () => {
  const onChange = jest.fn();
  render(
    <>
      <Button>Host action</Button>
      <ScopedField onChange={onChange} />
    </>,
  );
  expect(screen.getByRole('button', { name: 'Host action' })).toHaveClass(
    'MuiButton-root',
  );
  expect(
    screen.getByRole('button', { name: 'Open field dialog' }),
  ).not.toHaveClass('MuiButton-root');
  expect(screen.getByLabelText('Field value')).not.toHaveClass(
    'MuiInputBase-input',
  );
  fireEvent.change(screen.getByLabelText('Field value'), {
    target: { value: 'requests' },
  });
  expect(onChange).toHaveBeenCalledWith('requests');
  fireEvent.click(screen.getByRole('button', { name: 'Open field dialog' }));
  expect(
    within(screen.getByRole('dialog')).getByRole('button', {
      name: 'Dialog action',
    }),
  ).not.toHaveClass('MuiButton-root');
});

it('reattaches overlay styles when a field popup closes and reopens', () => {
  const Popup = withFieldStyles(({ open }: { open: boolean }) =>
    open ? <Paper data-testid="field-popup">Popup content</Paper> : null,
  );
  const theme = createTheme();
  const inheritedSheetsCache = new Map();
  const content = (open: boolean) => (
    <StylesProvider sheetsCache={inheritedSheetsCache}>
      <ThemeProvider theme={theme}>
        <Popup open={open} />
      </ThemeProvider>
    </StylesProvider>
  );
  const { rerender } = render(content(true));
  expect(screen.getByTestId('field-popup')).toHaveStyle({
    backgroundColor: '#fff',
  });
  rerender(content(false));
  rerender(content(true));
  expect(screen.getByTestId('field-popup')).toHaveStyle({
    backgroundColor: '#fff',
  });
});
