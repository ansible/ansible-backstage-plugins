import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { PageHeaderSection } from './PageHeaderSection';

it('renders Collections without a page Sync action', () => {
  render(<PageHeaderSection />);
  expect(screen.getByText('Collections')).toBeInTheDocument();
  expect(
    screen.queryByRole('button', { name: 'Sync Now' }),
  ).not.toBeInTheDocument();
});
