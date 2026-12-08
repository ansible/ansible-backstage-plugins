import { render, cleanup } from '@testing-library/react';
import { LocationListener } from './LocationListener';
import { useLocation } from 'react-router-dom';

const mockNavigate = jest.fn();

jest.mock('react-router-dom', () => ({
  ...jest.requireActual('react-router-dom'),
  useNavigate: () => mockNavigate,
  useLocation: jest.fn(),
}));

describe('LocationListener', () => {
  beforeEach(() => {
    mockNavigate.mockClear();
    cleanup();
  });

  it('redirects / and /create to /self-service/catalog', () => {
    const locations = ['/', '/create'];
    locations.forEach(path => {
      (useLocation as jest.Mock).mockReturnValue({ pathname: path });
      render(<LocationListener />);
      expect(mockNavigate).toHaveBeenCalledWith('/self-service/catalog', {
        replace: true,
      });
      mockNavigate.mockClear();
      cleanup();
    });
  });

  it('redirects /create/templates/:namespace/:templateName to self-service equivalents', () => {
    (useLocation as jest.Mock).mockReturnValue({
      pathname: '/create/templates/default/my-job-template',
    });
    render(<LocationListener />);
    expect(mockNavigate).toHaveBeenCalledWith(
      '/self-service/create/templates/default/my-job-template',
      { replace: true },
    );
  });

  it('redirects the removed task list route to the catalog', () => {
    (useLocation as jest.Mock).mockReturnValue({ pathname: '/create/tasks' });
    render(<LocationListener />);
    expect(mockNavigate).toHaveBeenCalledWith('/self-service/catalog', {
      replace: true,
    });
  });

  it('leaves native task detail routes to the Backstage scaffolder', () => {
    (useLocation as jest.Mock).mockReturnValue({
      pathname: '/create/tasks/abc123-task-id',
    });
    render(<LocationListener />);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('redirects any unknown /create/* paths to /self-service/catalog', () => {
    // Test catch-all for unexpected /create/* paths
    (useLocation as jest.Mock).mockReturnValue({
      pathname: '/create/some/unknown/path',
    });
    render(<LocationListener />);
    expect(mockNavigate).toHaveBeenCalledWith('/self-service/catalog', {
      replace: true,
    });
  });

  it.each(['/catalog-import', '/CATALOG-IMPORT/'])(
    'redirects the legacy stock route %s to guarded registration',
    pathname => {
      (useLocation as jest.Mock).mockReturnValue({
        pathname,
        search: '?step=1',
        hash: '#import',
      });
      render(<LocationListener />);
      expect(mockNavigate).toHaveBeenCalledWith(
        {
          pathname: '/self-service/register',
          search: '?step=1',
          hash: '#import',
        },
        { replace: true },
      );
    },
  );

  it('leaves the guarded registration route in place', () => {
    (useLocation as jest.Mock).mockReturnValue({
      pathname: '/self-service/register',
    });
    render(<LocationListener />);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('redirects bare /catalog to /self-service/catalog', () => {
    (useLocation as jest.Mock).mockReturnValue({ pathname: '/catalog' });
    render(<LocationListener />);
    expect(mockNavigate).toHaveBeenCalledWith('/self-service/catalog', {
      replace: true,
    });
  });

  it('redirects /catalog/default/template/:templateName correctly', () => {
    const templateName = 'my-template';
    (useLocation as jest.Mock).mockReturnValue({
      pathname: `/catalog/default/template/${templateName}`,
    });
    render(<LocationListener />);
    expect(mockNavigate).toHaveBeenCalledWith(
      `/self-service/catalog/default/${templateName}`,
      { replace: true },
    );
  });

  it('redirects any unknown /catalog/* paths to /self-service/catalog', () => {
    const paths = [
      '/catalog/default/Component/my-component',
      '/catalog/some/other/path',
    ];
    paths.forEach(path => {
      (useLocation as jest.Mock).mockReturnValue({ pathname: path });
      render(<LocationListener />);
      expect(mockNavigate).toHaveBeenCalledWith('/self-service/catalog', {
        replace: true,
      });
      mockNavigate.mockClear();
      cleanup();
    });
  });

  it('does not redirect unrelated paths', () => {
    (useLocation as jest.Mock).mockReturnValue({ pathname: '/settings' });
    render(<LocationListener />);
    expect(mockNavigate).not.toHaveBeenCalled();
  });

  it('returns null (renders nothing)', () => {
    (useLocation as jest.Mock).mockReturnValue({ pathname: '/settings' });
    const { container } = render(<LocationListener />);
    expect(container.innerHTML).toBe('');
  });
});
