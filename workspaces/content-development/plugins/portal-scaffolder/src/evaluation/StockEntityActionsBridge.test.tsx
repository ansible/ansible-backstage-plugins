import '@testing-library/jest-dom';
import { render, fireEvent, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { alertApiRef } from '@backstage/core-plugin-api';
import { EntityProvider } from '@backstage/plugin-catalog-react';
import { Button, Menu, MenuTrigger } from '@backstage/ui';
import {
  StockActionsProvider,
  StockEntityActionItems,
  type StockAction,
} from './StockEntityActionsBridge';

jest.mock('@backstage/plugin-catalog/alpha', () => ({
  __esModule: true,
  default: { getExtension: () => ({ override: () => ({}) }) },
}));
jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  ExtensionBoundary: ({ children }: { children: React.ReactNode }) => children,
}));

function action(
  id: string,
  useProps: StockAction['data']['useProps'],
  filter = () => true,
): StockAction {
  return {
    id,
    node: {} as StockAction['node'],
    data: { icon: <span />, useProps },
    filter,
  };
}
async function openMenu(actions: StockAction[]) {
  const post = jest.fn();
  render(
    <MemoryRouter>
      <TestApiProvider apis={[[alertApiRef, { post }]]}>
        <EntityProvider
          entity={{
            apiVersion: 'backstage.io/v1alpha1',
            kind: 'Component',
            metadata: { name: 'repo' },
          }}
        >
          <StockActionsProvider actions={actions}>
            <MenuTrigger>
              <Button>Actions</Button>
              <Menu>
                <StockEntityActionItems />
              </Menu>
            </MenuTrigger>
          </StockActionsProvider>
        </EntityProvider>
      </TestApiProvider>
    </MemoryRouter>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  await screen.findByRole('menu');
  return post;
}

it('keeps contributed stock callbacks and filters out ineligible actions before invoking hooks', async () => {
  const click = jest.fn();
  const excluded = jest.fn(() => ({
    title: 'Wrong entity',
    onClick: jest.fn(),
  }));
  await openMenu([
    action('upstream-new-action', () => ({
      title: 'Upstream action',
      onClick: click,
    })),
    action('excluded', excluded, () => false),
  ]);
  expect(
    screen.queryByRole('menuitem', { name: 'Wrong entity' }),
  ).not.toBeInTheDocument();
  expect(excluded).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Upstream action' }));
  await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
});

it('preserves a permission-disabled action without running its handler', async () => {
  const click = jest.fn();
  await openMenu([
    action('delete', () => ({
      title: 'Unregister entity',
      disabled: true,
      onClick: click,
    })),
  ]);
  const item = screen.getByRole('menuitem', { name: 'Unregister entity' });
  expect(item).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(item);
  expect(click).not.toHaveBeenCalled();
});

it('preserves href actions supplied by another plugin', async () => {
  await openMenu([
    action('docs', () => ({ title: 'Documentation', href: '/docs/repo' })),
  ]);
  expect(
    screen.getByRole('menuitem', { name: 'Documentation' }),
  ).toHaveAttribute('href', '/docs/repo');
});

it('reports a failed stock callback instead of silently discarding it', async () => {
  const post = await openMenu([
    action('failure', () => ({
      title: 'Failing action',
      onClick: async () => {
        throw new Error('Unavailable');
      },
    })),
  ]);
  fireEvent.click(screen.getByRole('menuitem', { name: 'Failing action' }));
  await waitFor(() =>
    expect(post).toHaveBeenCalledWith({
      message: 'Unavailable',
      severity: 'error',
    }),
  );
});
