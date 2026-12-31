import '@testing-library/jest-dom';
import { renderInTestApp } from '@backstage/test-utils';
import { screen } from '@testing-library/react';
import { CollectionsCatalogPage } from './CollectionsCatalogPage';

jest.mock('./CollectionsListPage', () => ({
  CollectionsContent: () => <div>Collections list</div>,
}));
jest.mock('./CollectionDetailsPage', () => ({
  CollectionDetailsPage: () => null,
}));

it('renders the header and list without a page Sync action', async () => {
  await renderInTestApp(<CollectionsCatalogPage />);
  expect(screen.getByText('Collections')).toBeInTheDocument();
  expect(screen.getByText('Collections list')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sync Now' }),
  ).not.toBeInTheDocument();
});
