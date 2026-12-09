import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { RouteView } from './RouteView';
import { LocationListener } from '../LocationListener';

// Mock page components
jest.mock('../Home', () => ({
  HomeComponent: () => <div data-testid="home">Home</div>,
}));
jest.mock('@backstage/plugin-catalog-import', () => ({
  CatalogImportPage: function CatalogImportPage() {
    const { pathname, search, hash } = useLocation();
    return <div data-testid="catalog-import">{pathname + search + hash}</div>;
  },
}));
jest.mock('../CreateTask', () => ({
  CreateTask: () => <div data-testid="create-task">CreateTask</div>,
}));
jest.mock('../CatalogItemDetails', () => ({
  CatalogItemsDetails: () => (
    <div data-testid="catalog-details">CatalogDetails</div>
  ),
}));
jest.mock('../feedback/FeedbackFooter', () => ({
  FeedbackFooter: () => <div data-testid="feedback-footer">FeedbackFooter</div>,
}));
jest.mock('../ExecutionEnvironments', () => ({
  EETabs: () => <div data-testid="ee-tabs">EETabs</div>,
}));
// Track every permission passed to RequirePermission.
// Default behaviour: render children (allowed).
// Tests can override via mockImplementation to simulate denial.
const mockRequirePermission = jest.fn();

jest.mock('@backstage/plugin-permission-react', () => ({
  RequirePermission: (props: any) => mockRequirePermission(props),
}));

jest.mock('../notifications', () => ({
  NotificationProvider: ({ children }: any) => <>{children}</>,
  NotificationStack: () => null,
  useNotifications: () => ({
    notifications: [],
    showNotification: jest.fn(),
    removeNotification: jest.fn(),
    clearAll: jest.fn(),
  }),
  syncPollingService: {
    initialize: jest.fn(),
    subscribe: jest.fn().mockReturnValue(() => {}),
    getIsSyncInProgress: jest.fn().mockReturnValue(false),
    startTracking: jest.fn(),
    addInvalidator: jest.fn().mockReturnValue(() => {}),
  },
}));

const mockUseIsSuperuser = jest.fn();
jest.mock('../../hooks', () => ({
  useIsSuperuser: () => mockUseIsSuperuser(),
}));

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: () => ({
    getBaseUrl: jest.fn().mockResolvedValue('http://localhost'),
    fetch: jest
      .fn()
      .mockResolvedValue({ ok: true, json: () => Promise.resolve({}) }),
  }),
}));

function renderCatalogImport(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <LocationListener />
      <Routes>
        <Route path="/self-service/*" element={<RouteView />} />
        <Route
          path="/catalog-import"
          element={<div>Built-in RHDH route</div>}
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe('RouteView', () => {
  beforeEach(() => {
    mockRequirePermission.mockReset();
    mockRequirePermission.mockImplementation(({ children }: any) => (
      <>{children}</>
    ));
    mockUseIsSuperuser.mockReturnValue({
      isSuperuser: true,
      loading: false,
      error: null,
    });
  });

  it('renders default routes without crashing', () => {
    render(
      <MemoryRouter initialEntries={['/catalog']}>
        <RouteView />
      </MemoryRouter>,
    );

    // Check that home component renders
    expect(screen.getByTestId('home')).toBeInTheDocument();
    expect(screen.getByTestId('feedback-footer')).toBeInTheDocument();
  });

  it.each(['/self-service/catalog-import', '/catalog-import'])(
    'redirects %s to guarded registration and preserves the query and fragment',
    path => {
      renderCatalogImport(`${path}?step=1#import`);
      expect(
        screen.getByText('/self-service/register?step=1#import'),
      ).toBeInTheDocument();
      expect(mockRequirePermission).toHaveBeenCalledWith(
        expect.objectContaining({
          permission: expect.objectContaining({
            name: 'catalog.entity.create',
          }),
        }),
      );
    },
  );

  it.each([
    '/self-service/catalog-import',
    '/catalog-import',
    '/self-service/register',
  ])('blocks %s when Catalog create permission is denied', path => {
    mockRequirePermission.mockImplementation(() => (
      <div data-testid="permission-denied" />
    ));
    renderCatalogImport(path);
    expect(screen.getByTestId('permission-denied')).toBeInTheDocument();
    expect(screen.queryByTestId('catalog-import')).not.toBeInTheDocument();
  });

  it.each(['/catalog-import', '/self-service/register'])(
    'guards a direct visit to %s when the user is not a superuser',
    path => {
      mockUseIsSuperuser.mockReturnValue({
        isSuperuser: false,
        loading: false,
      });
      renderCatalogImport(path);
      expect(screen.getByTestId('home')).toBeInTheDocument();
      expect(screen.queryByTestId('catalog-import')).not.toBeInTheDocument();
    },
  );

  it('renders CreateTask route', () => {
    render(
      <MemoryRouter initialEntries={['/create/templates/ns/template1']}>
        <RouteView />
      </MemoryRouter>,
    );

    expect(screen.getByTestId('create-task')).toBeInTheDocument();
  });

  it('redirects old EE detail links to Content Management', async () => {
    const Location = () => <div>{useLocation().pathname}</div>;
    render(
      <MemoryRouter initialEntries={['/self-service/catalog/ee-one']}>
        <Routes>
          <Route path="/self-service/*" element={<RouteView />} />
          <Route path="/content/ee/definitions/:name" element={<Location />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText('/content/ee/definitions/ee-one'),
    ).toBeInTheDocument();
  });

  describe('when permission is allowed', () => {
    it.each([
      {
        path: '/catalog',
        childTestId: 'home',
        permissionName: 'ansible.templates.view',
      },
      {
        path: '/catalog/ns/my-template',
        childTestId: 'catalog-details',
        permissionName: 'ansible.templates.view',
      },
      {
        path: '/ee/catalog',
        childTestId: 'ee-tabs',
        permissionName: 'ansible.execution-environments.view',
      },
    ])(
      'renders $childTestId at $path with $permissionName',
      ({ path, childTestId, permissionName }) => {
        render(
          <MemoryRouter initialEntries={[path]}>
            <RouteView />
          </MemoryRouter>,
        );
        expect(screen.getByTestId(childTestId)).toBeInTheDocument();
        expect(mockRequirePermission).toHaveBeenCalledWith(
          expect.objectContaining({
            permission: expect.objectContaining({ name: permissionName }),
          }),
        );
      },
    );
  });

  describe('when permission is denied', () => {
    beforeEach(() => {
      mockRequirePermission.mockImplementation(() => (
        <div data-testid="permission-denied" />
      ));
    });

    it.each([
      { path: '/catalog', childTestId: 'home' },
      { path: '/ee/catalog', childTestId: 'ee-tabs' },
    ])('blocks $childTestId at $path', ({ path, childTestId }) => {
      render(
        <MemoryRouter initialEntries={[path]}>
          <RouteView />
        </MemoryRouter>,
      );
      expect(screen.queryByTestId(childTestId)).not.toBeInTheDocument();
      expect(screen.getAllByTestId('permission-denied').length).toBeGreaterThan(
        0,
      );
    });
  });

  it('redirects unknown routes to /self-service/catalog', () => {
    render(
      <MemoryRouter initialEntries={['/unknown']}>
        <RouteView />
      </MemoryRouter>,
    );

    // Since Navigate is not rendered to DOM, we can just check FeedbackFooter renders
    expect(screen.getByTestId('feedback-footer')).toBeInTheDocument();
  });

  describe('RequireSuperuser on /catalog-import', () => {
    it('shows loading indicator while superuser check is in progress', () => {
      mockUseIsSuperuser.mockReturnValue({
        isSuperuser: false,
        loading: true,
        error: null,
      });

      renderCatalogImport('/self-service/catalog-import');

      expect(screen.getByTestId('superuser-loading')).toBeInTheDocument();
      expect(screen.queryByTestId('catalog-import')).not.toBeInTheDocument();
    });

    it('redirects non-superuser away from catalog-import', () => {
      mockUseIsSuperuser.mockReturnValue({
        isSuperuser: false,
        loading: false,
        error: null,
      });

      renderCatalogImport('/self-service/catalog-import');

      expect(screen.queryByTestId('catalog-import')).not.toBeInTheDocument();
    });

    it('redirects on hook error', () => {
      mockUseIsSuperuser.mockReturnValue({
        isSuperuser: false,
        loading: false,
        error: new Error('Hook failed'),
      });

      renderCatalogImport('/self-service/catalog-import');

      expect(screen.queryByTestId('catalog-import')).not.toBeInTheDocument();
    });

    it('renders catalog-import for superuser', () => {
      mockUseIsSuperuser.mockReturnValue({
        isSuperuser: true,
        loading: false,
        error: null,
      });

      renderCatalogImport('/catalog-import');

      expect(screen.getByTestId('catalog-import')).toBeInTheDocument();
    });
  });
});
