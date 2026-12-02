import { fireEvent, render, screen } from '@testing-library/react';
import { ThemeProvider, createTheme } from '@material-ui/core/styles';
import { LinksCard } from './LinksCard';

it('invokes the archive download action', () => {
  const onDownloadArchive = jest.fn();
  render(
    <ThemeProvider theme={createTheme()}>
      <LinksCard onDownloadArchive={onDownloadArchive} />
    </ThemeProvider>,
  );

  fireEvent.click(screen.getByText('Download EE files'));

  expect(onDownloadArchive).toHaveBeenCalledTimes(1);
});
