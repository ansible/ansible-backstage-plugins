import { useState } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  CollectionCards,
  validatePortalResourcePicker,
} from './CollectionCards';
import { collectionsDefinition } from './definitions';
import type { CollectionItem } from './types';
import '@testing-library/jest-dom';

const alpha = { name: 'community.general', source: 'Hub', version: '1.0.0' };
const beta = { name: 'ansible.posix', source: 'Hub', version: '3.0.0' };
const definition = collectionsDefinition(async () => [
  {
    name: alpha.name,
    sources: ['Hub', 'Other Hub'],
    sourceVersions: { Hub: ['1.0.0', '2.0.0'], 'Other Hub': ['2.0.0'] },
  },
]);

test.each(['Hub', 'Other Hub'])(
  'Add collection from %s replaces by name in place and survives remount',
  async source => {
    const user = userEvent.setup();
    let saved: CollectionItem[] = [alpha, beta];

    function Harness() {
      const [value, setValue] = useState(saved);
      return (
        <CollectionCards
          definition={definition}
          value={value}
          onChange={next => {
            saved = next;
            setValue(next);
          }}
        />
      );
    }

    const screenView = render(<Harness />);
    const draft = within(
      screen.getByRole('region', { name: 'Add collection' }),
    );
    const add = screen.getByRole('button', { name: 'Add collection' });
    async function choose(label: RegExp, option: string) {
      await user.click(draft.getByRole('textbox', { name: label }));
      await user.keyboard('{ArrowDown}');
      await user.click(await screen.findByRole('option', { name: option }));
    }

    expect(add).toBeDisabled();
    await choose(/^Collection/, alpha.name);
    expect(add).toBeDisabled();
    await choose(/^Source/, source);
    await choose(/^Version/, '2.0.0');
    expect(saved).toEqual([alpha, beta]);
    await user.click(add);
    expect(saved).toEqual([{ ...alpha, source, version: '2.0.0' }, beta]);
    expect(draft.getByRole('textbox', { name: /^Collection/ })).toHaveValue('');

    screenView.unmount();
    render(<Harness />);
    await waitFor(() =>
      expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
    );
    const original = within(
      screen.getByRole('region', { name: 'Collection 1' }),
    );
    expect(original.getByRole('textbox', { name: /^Version/ })).toHaveValue(
      '2.0.0',
    );
    expect(
      screen.queryByRole('region', { name: 'Collection 3' }),
    ).not.toBeInTheDocument();
  },
);

test('shows an empty draft and removes a saved card without adding the draft', async () => {
  const change = jest.fn();
  const { rerender } = render(
    <CollectionCards
      definition={definition}
      value={[alpha]}
      onChange={change}
    />,
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Remove Collection 1' }),
  );
  expect(change).toHaveBeenCalledWith([]);
  rerender(
    <CollectionCards definition={definition} value={[]} onChange={change} />,
  );
  expect(screen.getByRole('region', { name: 'Add collection' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Add collection' })).toBeDisabled();
  await waitFor(() =>
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
  );
  expect(change).toHaveBeenCalledTimes(1);
});

test('only incomplete saved collections block Review', () => {
  const addError = jest.fn();
  const validate = (variant: string, rows: CollectionItem[]) =>
    validatePortalResourcePicker(
      rows,
      { addError },
      { uiSchema: { 'ui:options': { variant } } },
    );
  validate('collections', []);
  validate('collections', [alpha, { name: 'community.general' }]);
  validate('aap-credentials', [{ name: 'credential', source: '' }]);
  expect(addError).not.toHaveBeenCalled();
  validate('collections', [alpha, { ...beta, source: '' }]);
  expect(addError).toHaveBeenCalledWith(
    expect.stringContaining('Collection 2'),
  );
});

test('keeps a saved name-only default unchanged but rejects explicitly clearing a source', async () => {
  const change = jest.fn();
  const saved = { name: 'community.general' };
  const view = render(
    <CollectionCards
      definition={definition}
      value={[saved]}
      onChange={change}
    />,
  );
  await waitFor(() =>
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
  );
  expect(screen.queryByRole('alert')).toBeNull();
  expect(change).not.toHaveBeenCalled();
  view.rerender(
    <CollectionCards
      definition={definition}
      value={[alpha]}
      onChange={change}
    />,
  );
  const source = within(
    screen.getByRole('region', { name: 'Collection 1' }),
  ).getByRole('textbox', { name: /^Source/ });
  await userEvent.clear(source);
  await userEvent.tab();
  expect(change).toHaveBeenCalledWith([{ name: alpha.name, source: '' }]);
});

test('retries a failed source lookup on a saved card without changing the saved selection', async () => {
  const change = jest.fn();
  const sources = jest
    .fn()
    .mockRejectedValueOnce(new Error('lookup failed'))
    .mockResolvedValueOnce([{ name: alpha.source }]);
  const config = collectionsDefinition(async resource =>
    resource === 'collection_sources' ? sources() : [],
  );
  render(
    <CollectionCards definition={config} value={[alpha]} onChange={change} />,
  );
  const saved = within(screen.getByRole('region', { name: 'Collection 1' }));
  await userEvent.click(
    await saved.findByRole('button', { name: 'Retry Source' }),
  );
  await waitFor(() => expect(sources).toHaveBeenCalledTimes(2));
  expect(saved.queryByRole('button', { name: 'Retry Source' })).toBeNull();
  expect(saved.getByRole('textbox', { name: /^Source/ })).toHaveValue(
    alpha.source,
  );
  expect(saved.getByRole('textbox', { name: /^Version/ })).toHaveValue(
    alpha.version,
  );
  expect(change).not.toHaveBeenCalled();
});
