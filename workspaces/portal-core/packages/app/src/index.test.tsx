import { createElement } from 'react';

const mockRender = jest.fn();
const mockCreateRoot = jest.fn(() => ({ render: mockRender }));
const mockNativeApp = createElement('div', null, 'Native Portal');

jest.mock('@backstage/cli/asset-types', () => ({}), { virtual: true });
jest.mock('@backstage/ui/css/styles.css', () => ({}), { virtual: true });
jest.mock('react-dom/client', () => ({
  __esModule: true,
  default: { createRoot: mockCreateRoot },
}));
jest.mock('./AppNfs', () => ({ __esModule: true, default: mockNativeApp }));

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
  jest.clearAllMocks();
});

afterEach(() => window.history.replaceState({}, '', '/'));

it.each(['/', '/?portalFrontend=legacy', '/?portalFrontend=nfs'])(
  'renders the native app at %s',
  path => {
    window.history.replaceState({}, '', path);
    jest.isolateModules(() => require('./index'));

    expect(mockCreateRoot).toHaveBeenCalledTimes(1);
    expect(mockCreateRoot).toHaveBeenCalledWith(
      document.getElementById('root'),
    );
    expect(mockRender).toHaveBeenCalledTimes(1);
    expect(mockRender).toHaveBeenCalledWith(mockNativeApp);
  },
);
