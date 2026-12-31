import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { RepositoriesPageHeaderSection } from './RepositoriesPageHeaderSection';

it('renders Git Repositories without a page Sync action', () => {
  render(
    <RepositoriesPageHeaderSection
      actions={<button type="button">Add repository</button>}
    />,
  );
  expect(screen.getByText('Git Repositories')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sync Now' }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByRole('button', { name: 'Add repository' }),
  ).toBeInTheDocument();
});
