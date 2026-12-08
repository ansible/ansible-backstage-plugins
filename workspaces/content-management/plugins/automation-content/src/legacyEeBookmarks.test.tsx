import {
  legacyScaffolderRedirectDataRef,
  type LegacyScaffolderRedirectProps,
} from '@ansible/portal-extension-api/alpha';
import type { ComponentProps } from 'react';
import { useRouteRef } from '@backstage/frontend-plugin-api';
import { createExtensionTester } from '@backstage/frontend-test-utils';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { legacyEeBookmarks } from './legacyEeBookmarks';

jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRef: jest.fn(),
}));

const { routes, templates } = createExtensionTester(legacyEeBookmarks).get(
  legacyScaffolderRedirectDataRef,
);

function Redirect({
  pathname,
  search,
}: ComponentProps<LegacyScaffolderRedirectProps['Redirect']>) {
  return (
    <output>
      {pathname ?? 'Unavailable'}
      {search && `?${search}`}
    </output>
  );
}

function renderBookmark(url: string, destination?: string) {
  jest
    .mocked(useRouteRef)
    .mockReturnValue(destination === undefined ? undefined : () => destination);
  const props = { Redirect, templatesPath: '/workflows/templates' };
  const ControllerPicker = templates!.component;

  render(
    <MemoryRouter initialEntries={[url]}>
      <Routes>
        {routes!.map(({ path, component: Bookmark }) => (
          <Route key={path} path={path} element={<Bookmark {...props} />} />
        ))}
        <Route path="catalog" element={<ControllerPicker {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

it.each([
  ['/catalog/my%20ee', '/definitions', '/definitions/my%20ee'],
  ['/catalog/my%20ee', '/definitions/', '/definitions/my%20ee'],
  ['/ee/catalog', '/definitions', '/definitions'],
  ['/catalog/my%20ee', undefined, 'Unavailable'],
])(
  'redirects %s with configured definitions path %s',
  (url, path, expected) => {
    renderBookmark(url, path);
    expect(screen.getByRole('status').textContent).toBe(expected);
  },
);

it('replaces legacy EE filters while keeping other query parameters', () => {
  renderBookmark('/ee/create?filters%5Btype%5D=old&keep=value');
  const [pathname, search] = screen.getByRole('status').textContent!.split('?');
  expect(pathname).toBe('/workflows/templates');
  expect(Object.fromEntries(new URLSearchParams(search))).toEqual({
    keep: 'value',
    'filters[kind]': 'template',
    'filters[tags]': 'execution-environment',
  });
});

it('matches the legacy Controller picker query and resolves the picker route', () => {
  expect(templates!.matches('?create=use-in-controller')).toBe(true);
  expect(templates!.matches('?create=other')).toBe(false);
  expect(templates!.matches('')).toBe(false);
  renderBookmark('/catalog?create=use-in-controller', '/controller-templates');
  expect(screen.getByRole('status').textContent).toBe('/controller-templates');
});
