import '@testing-library/jest-dom';
import { render, screen } from '@testing-library/react';
import { useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  CollectionsEmptyState,
  type CollectionsEmptyStateProps,
} from './CollectionsEmptyState';

jest.mock('@ansible/portal-plugin-sdk', () => ({
  ...jest.requireActual('@ansible/portal-plugin-sdk'),
  useIsSuperuser: jest.fn(),
}));

describe('CollectionsEmptyState', () => {
  const mount = (props: CollectionsEmptyStateProps = {}) =>
    render(<CollectionsEmptyState {...props} />);

  beforeEach(() => {
    jest.clearAllMocks();
    jest
      .mocked(useIsSuperuser)
      .mockReturnValue({ isSuperuser: true, loading: false, error: null });
  });

  it('points administrators to the masthead', () => {
    mount();
    expect(
      screen.getByRole('heading', { name: 'No Collections Found' }),
    ).toBeVisible();
    expect(
      screen.getByText(/Use the Sync resources icon in the masthead/),
    ).toBeVisible();
    expect(
      screen.queryByRole('button', { name: 'Sync Now' }),
    ).not.toBeInTheDocument();
  });

  it('provides configuration guidance and a contributor-owned documentation link', () => {
    mount({
      hasConfiguredSources: false,
      configDocsUrl: '/configuration-guide',
    });
    expect(
      screen.getByRole('heading', { name: 'No content sources configured' }),
    ).toBeVisible();
    const link = screen.getByRole('link', { name: 'View Documentation' });
    expect(link).toHaveAttribute('href', '/configuration-guide');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    expect(
      screen.queryByRole('button', { name: 'Sync Now' }),
    ).not.toBeInTheDocument();
  });

  it('uses the existing documentation destination by default', () => {
    mount({ hasConfiguredSources: false });
    expect(
      screen.getByRole('link', { name: 'View Documentation' }),
    ).toHaveAttribute('href', 'https://red.ht/self-service-config-docs');
  });

  it.each([
    { loading: false, error: null },
    { loading: true, error: null },
    { loading: false, error: new Error('Unavailable') },
  ])(
    'does not expose admin actions without confirmed superuser access: %j',
    state => {
      jest
        .mocked(useIsSuperuser)
        .mockReturnValue({ isSuperuser: false, ...state });
      const { rerender } = mount();
      expect(
        screen.getByText(/Contact your organization administrator to sync/),
      ).toBeVisible();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
      rerender(<CollectionsEmptyState hasConfiguredSources={false} />);
      expect(
        screen.getByText(/Contact your organization administrator to add/),
      ).toBeVisible();
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(screen.queryByRole('button')).not.toBeInTheDocument();
    },
  );

  it('preserves repository-filter guidance without offering global configuration or sync', () => {
    mount({ repositoryFilter: true, hasConfiguredSources: false });
    expect(
      screen.getByRole('heading', {
        name: 'No collections discovered from this repository',
      }),
    ).toBeVisible();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
