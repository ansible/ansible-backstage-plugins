import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MenuItem } from '@material-ui/core';
import type { Entity } from '@backstage/catalog-model';
import { DefinitionActionsMenu } from './DefinitionActionsMenu';

const mockNativeItems = jest.fn((_props: unknown) => null as React.ReactNode);
jest.mock('@ansible/portal-extension-host/alpha', () => ({
  NativeEntityActionItems: (props: unknown) => mockNativeItems(props),
}));
jest.mock('../../UnregisterEntityDialog', () => ({
  UnregisterEntityDialog: ({
    open,
    onConfirm,
    onClose,
  }: {
    open: boolean;
    onConfirm: () => void;
    onClose: () => void;
  }) =>
    open ? (
      <div role="dialog">
        <button onClick={onConfirm}>Confirm removal</button>
        <button onClick={onClose}>Cancel</button>
      </div>
    ) : null,
}));
const entity: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: {
    name: 'example',
    uid: 'ee-uid',
    annotations: {
      'backstage.io/edit-url':
        'https://github.com/org/repo/edit/main/catalog-info.yaml',
      'backstage.io/source-location':
        'url:https://github.com/org/repo/blob/main/catalog-info.yaml',
    },
  },
};
const removed = jest.fn();
function renderMenu(selected = entity) {
  return render(
    <DefinitionActionsMenu
      entity={selected}
      native={{ actions: [] } as never}
      onRemoved={removed}
    />,
  );
}
beforeEach(() => {
  removed.mockClear();
  mockNativeItems.mockImplementation(() => <MenuItem>Build</MenuItem>);
});
it('keeps contributed Build and all browsing actions in one contained, bottom-anchored menu', async () => {
  const { container } = renderMenu();
  const trigger = screen.getByRole('button', { name: 'Actions' });
  expect(trigger).toHaveClass('MuiButton-containedPrimary');
  jest.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
    top: 40,
    bottom: 80,
    left: 100,
    right: 220,
    width: 120,
    height: 40,
    x: 100,
    y: 40,
    toJSON: () => ({}),
  });
  fireEvent.click(trigger);

  expect(screen.getAllByRole('menuitem').map(item => item.textContent)).toEqual(
    ['Build', 'Edit definition', 'View in source', 'Delete'],
  );
  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: 'Build' })).toHaveFocus(),
  );
  expect(
    screen
      .getByRole('menuitem', { name: 'Edit definition' })
      .querySelector('svg'),
  ).toBeInTheDocument();
  expect(
    screen.getByRole('menuitem', { name: 'Delete' }).querySelector('svg'),
  ).toBeInTheDocument();
  await waitFor(() =>
    expect(screen.getByRole('menu').closest('.MuiPopover-paper')).toHaveStyle({
      top: '80px',
    }),
  );
  expect(container.querySelectorAll('button')).toHaveLength(1);
});
it.each([
  ['Edit definition', 'https://github.com/org/repo/edit/main/example.yml'],
  ['View in source', 'https://github.com/org/repo/blob/main/example.yml'],
])(
  'opens the correct definition URL for %s and closes the menu',
  async (label, destination) => {
    const open = jest.spyOn(window, 'open').mockImplementation();
    renderMenu();
    fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
    fireEvent.click(screen.getByRole('menuitem', { name: label }));
    expect(open).toHaveBeenCalledWith(
      destination,
      '_blank',
      'noopener,noreferrer',
    );
    await waitFor(() =>
      expect(screen.queryByRole('menu')).not.toBeInTheDocument(),
    );
    open.mockRestore();
  },
);
it('requires confirmation for removal and returns to browsing only after confirmation', async () => {
  renderMenu();
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  expect(removed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(removed).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name: 'Delete' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm removal' }));
  expect(removed).toHaveBeenCalledTimes(1);
});
it('supports keyboard traversal between contributed and local items and restores trigger focus', async () => {
  const user = userEvent.setup();
  renderMenu();
  const trigger = screen.getByRole('button', { name: 'Actions' });
  trigger.focus();
  await user.keyboard('{Enter}');
  await waitFor(() =>
    expect(screen.getByRole('menuitem', { name: 'Build' })).toHaveFocus(),
  );
  await user.keyboard('{ArrowDown}');
  expect(
    screen.getByRole('menuitem', { name: 'Edit definition' }),
  ).toHaveFocus();
  await user.keyboard('{End}');
  expect(screen.getByRole('menuitem', { name: 'Delete' })).toHaveFocus();
  await user.keyboard('{Escape}');
  await waitFor(() => expect(trigger).toHaveFocus());
});
it('keeps deletion and contributions but hides source/edit for downloadable definitions', () => {
  renderMenu({
    ...entity,
    metadata: {
      ...entity.metadata,
      annotations: {
        ...entity.metadata.annotations,
        'ansible.io/download-experience': 'true',
      },
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  expect(
    screen.queryByRole('menuitem', { name: 'Edit definition' }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole('menuitem', { name: 'View in source' }),
  ).not.toBeInTheDocument();
  expect(screen.getByRole('menuitem', { name: 'Delete' })).toBeInTheDocument();
});
it('does not open unsafe annotation URLs', () => {
  const open = jest.spyOn(window, 'open').mockImplementation();
  renderMenu({
    ...entity,
    metadata: {
      ...entity.metadata,
      // eslint-disable-next-line no-script-url -- Test rejection of unsafe catalog metadata.
      annotations: { 'backstage.io/edit-url': 'javascript:alert(1)' },
    },
  });
  fireEvent.click(screen.getByRole('button', { name: 'Actions' }));
  expect(
    screen.getByRole('menuitem', { name: 'Edit definition' }),
  ).toHaveAttribute('aria-disabled', 'true');
  fireEvent.click(screen.getByRole('menuitem', { name: 'Edit definition' }));
  expect(open).not.toHaveBeenCalled();
  open.mockRestore();
});
