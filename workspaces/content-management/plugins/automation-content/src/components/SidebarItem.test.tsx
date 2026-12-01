import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { AutomationContentSidebarItem } from './SidebarItem';

jest.mock('@backstage/core-components', () => ({
  SidebarItem: ({ to, text }: { to: string; text: string }) => (
    <a href={to}>{text}</a>
  ),
}));

it('links to the content experience with its navigation label', () => {
  render(<AutomationContentSidebarItem />);

  expect(screen.getByRole('link', { name: 'Content' })).toHaveAttribute(
    'href',
    'automation-content',
  );
});
