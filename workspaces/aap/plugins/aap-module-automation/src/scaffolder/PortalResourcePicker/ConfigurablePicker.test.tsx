import { useState } from 'react';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  ConfigurablePicker,
  type PickerDefinition,
} from '@ansible/portal-core/configurable-picker';
import {
  collectionsDefinition,
  inventoryDefinition,
  credentialsDefinition,
  instanceGroupsDefinition,
} from './definitions';
import '@testing-library/jest-dom';

function Harness<T>({
  definition,
  initial = [],
  disabled = false,
}: {
  definition: PickerDefinition<T>;
  initial?: T[];
  disabled?: boolean;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <ConfigurablePicker
        definition={definition}
        value={value}
        onChange={setValue}
        disabled={disabled}
      />
      <output aria-label="Saved value">{JSON.stringify(value)}</output>
    </>
  );
}
async function choose(label: string, option: RegExp) {
  const user = userEvent.setup();
  const input = screen.getByRole('textbox', { name: new RegExp(`^${label}`) });
  await user.click(input);
  await user.keyboard('{ArrowDown}');
  await user.click(await screen.findByRole('option', { name: option }));
}
const inventory = {
  id: 4,
  name: 'Demo inventory',
  description: 'Engineering',
  organization: 1,
};
const collectionRows = [
  {
    name: 'community.general',
    sources: ['Hub'],
    sourceVersions: { Hub: ['1.0.0', '2.0.0'] },
  },
];

test('same configured engine supports inventory metadata and preserves complete numeric-ID object', async () => {
  const lookup = jest.fn().mockResolvedValue([inventory]);
  render(<Harness definition={inventoryDefinition(lookup)} />);
  await choose('Inventory', /Demo inventory/);
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([inventory]),
  );
  expect(lookup).toHaveBeenCalledWith('inventories');
});
test('collections dependencies, cached versions and aggregation serialize the existing contract', async () => {
  const lookup = jest.fn().mockResolvedValue(collectionRows);
  render(<Harness definition={collectionsDefinition(lookup)} />);
  expect(screen.getByRole('textbox', { name: /^Source/ })).toBeDisabled();
  await choose('Collection', /community.general/);
  await choose('Source', /^Hub$/);
  await choose('Version', /^2.0.0$/);
  await userEvent.click(screen.getByRole('button', { name: 'Add collection' }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([
      { name: 'community.general', source: 'Hub', version: '2.0.0' },
    ]),
  );
  expect(lookup).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('textbox', { name: /^Source/ })).toBeDisabled();
});
test('restores a saved version by its raw value without rewriting it on edit', async () => {
  const user = userEvent.setup();
  const saved = { name: 'community.general', source: 'Hub', version: '1.0.0' };
  const lookup = jest.fn(async (resource: string) => {
    if (resource === 'collections') {
      return [{ name: saved.name, sources: [saved.source] }];
    }
    if (resource === 'collection_sources') return [{ name: saved.source }];
    return [
      { name: 'Stable release', version: '1.0.0' },
      { name: 'Next release', version: '2.0.0' },
    ];
  });
  render(
    <Harness definition={collectionsDefinition(lookup)} initial={[saved]} />,
  );
  const edit = () =>
    user.click(screen.getByRole('button', { name: saved.name }));
  await edit();
  await waitFor(() =>
    expect(screen.getByRole('textbox', { name: /^Version/ })).toHaveValue(
      'Stable release',
    ),
  );
  await user.click(screen.getByRole('textbox', { name: /^Version/ }));
  await user.click(screen.getByRole('button', { name: 'Add collection' }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([saved]),
  );

  await edit();
  await choose('Version', /^Next release$/);
  await user.click(screen.getByRole('button', { name: 'Add collection' }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([{ ...saved, version: 'Next release' }]),
  );
  await user.click(
    screen.getByRole('button', { name: 'Remove community.general' }),
  );
  expect(screen.getByLabelText('Saved value')).toHaveTextContent('[]');
});
test('changing collection clears its dependent selections', async () => {
  const lookup = jest
    .fn()
    .mockResolvedValue([
      ...collectionRows,
      { name: 'ansible.posix', sources: ['Other'] },
    ]);
  render(<Harness definition={collectionsDefinition(lookup)} />);
  await choose('Collection', /community.general/);
  await choose('Source', /^Hub$/);
  await choose('Version', /^1.0.0$/);
  await choose('Collection', /ansible.posix/);
  expect(screen.getByRole('textbox', { name: /^Source/ })).toHaveValue('');
  expect(screen.getByRole('textbox', { name: /^Version/ })).toHaveValue('');
  expect(screen.getByRole('button', { name: 'Add collection' })).toBeDisabled();
});
test('saved inventory remains visible during failed lookup and successful retry', async () => {
  const lookup = jest
    .fn()
    .mockRejectedValueOnce(Error('private token'))
    .mockResolvedValue([inventory]);
  render(
    <Harness definition={inventoryDefinition(lookup)} initial={[inventory]} />,
  );
  await screen.findByRole('button', { name: 'Retry Inventory' });
  expect(screen.queryByText('private token')).not.toBeInTheDocument();
  expect(screen.getByRole('textbox', { name: 'Inventory' })).toHaveValue(
    'Demo inventory',
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'Retry Inventory' }),
  );
  await waitFor(() =>
    expect(
      screen.queryByRole('button', { name: 'Retry Inventory' }),
    ).not.toBeInTheDocument(),
  );
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([inventory]),
  );
});
test('empty results are distinct from lookup failure', async () => {
  render(<Harness definition={inventoryDefinition(async () => [])} />);
  await act(async () => {});
  expect(
    screen.queryByRole('button', { name: /Retry/ }),
  ).not.toBeInTheDocument();
  expect(screen.getByLabelText('Saved value')).toHaveTextContent('[]');
});
test('disabled field cannot change a saved inventory', async () => {
  render(
    <Harness
      definition={inventoryDefinition(async () => [inventory])}
      initial={[inventory]}
      disabled
    />,
  );
  expect(screen.getByRole('textbox', { name: 'Inventory' })).toBeDisabled();
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([inventory]),
  );
});
test('adapter uses provider fallback for uncached source and version lists', async () => {
  const lookup = jest.fn(async (resource: string) => {
    if (resource === 'collections') return [{ name: 'custom.collection' }];
    if (resource === 'collection_sources') return [{ name: 'Git' }];
    return [{ label: 'main / 1.2', version: '1.2' }];
  });
  const definition = collectionsDefinition(lookup);
  const rows = await definition.fields[0].load({});
  const selection = {
    collection: rows[0],
    source: { id: 'Git', label: 'Git' },
  };
  await definition.fields[1].load(selection);
  expect(await definition.fields[2].load(selection)).toEqual([
    {
      aliases: ['1.2', 'main / 1.2'],
      id: 'main / 1.2',
      label: 'main / 1.2',
      data: { label: 'main / 1.2', version: '1.2' },
    },
  ]);
  expect(lookup).toHaveBeenCalledWith('collection_sources', {
    collection: 'custom.collection',
  });
  expect(lookup).toHaveBeenCalledWith('collection_versions', {
    collection: 'custom.collection',
    source: 'Git',
  });
});
test('malformed inventory responses fail rather than returning broken selections', async () => {
  await expect(
    inventoryDefinition(async () => [{ name: 'Missing id' }]).fields[0].load(
      {},
    ),
  ).rejects.toThrow('Invalid inventory response');
});

test('typed source and version are preserved and duplicate collection replaces its record', async () => {
  const user = userEvent.setup();
  const lookup = jest.fn(async (resource: string) =>
    resource === 'collections' ? collectionRows : [],
  );
  render(
    <Harness
      definition={collectionsDefinition(lookup)}
      initial={[{ name: 'community.general', source: 'Old' }]}
    />,
  );
  await choose('Collection', /community.general/);
  await user.type(
    screen.getByRole('textbox', { name: /^Source/ }),
    'Custom source',
  );
  await user.tab();
  await user.type(screen.getByRole('textbox', { name: /^Version/ }), 'devel');
  await user.tab();
  await user.click(screen.getByRole('button', { name: 'Add collection' }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([
      { name: 'community.general', source: 'Custom source', version: 'devel' },
    ]),
  );
});
test('selected collection can be removed through the shared aggregation UI', async () => {
  render(
    <Harness
      definition={collectionsDefinition(async () => collectionRows)}
      initial={[{ name: 'community.general', source: 'Hub' }]}
    />,
  );
  await userEvent.click(
    screen.getByRole('button', { name: /Remove community.general/ }),
  );
  expect(screen.getByLabelText('Saved value')).toHaveTextContent('[]');
});
test('a selected collection can be reopened for editing', async () => {
  render(
    <Harness
      definition={collectionsDefinition(async resource =>
        resource === 'collections' ? collectionRows : [],
      )}
      initial={[{ name: 'community.general', source: 'Hub', version: '1.0.0' }]}
    />,
  );
  await userEvent.click(
    screen.getByRole('button', { name: 'community.general' }),
  );
  expect(screen.getByRole('textbox', { name: /^Collection/ })).toHaveValue(
    'community.general',
  );
  expect(screen.getByRole('textbox', { name: /^Source/ })).toHaveValue('Hub');
  expect(screen.getByRole('textbox', { name: /^Version/ })).toHaveValue(
    '1.0.0',
  );
});

// The draft fields are required to add a record, not to submit already saved records.
test('empty draft fields do not prevent submitting a saved collection', async () => {
  render(
    <form aria-label="Wizard">
      <Harness
        definition={collectionsDefinition(async () => collectionRows)}
        initial={[{ name: 'community.general', source: 'Hub' }]}
      />
    </form>,
  );
  expect(
    (
      screen.getByRole('form', { name: 'Wizard' }) as HTMLFormElement
    ).checkValidity(),
  ).toBe(true);
  expect(screen.getByRole('button', { name: 'Add collection' })).toBeDisabled();
});

test('credentials use one multi-select with type metadata and preserve whole records', async () => {
  const first = {
    id: 1,
    name: 'Demo Machine',
    summary_fields: { credential_type: { name: 'Machine' } },
    extra: 'kept',
  };
  const second = {
    id: 2,
    name: 'Demo Registry',
    credential_type_name: 'Container Registry',
  };
  const lookup = jest.fn().mockResolvedValue([first, second]);
  const user = userEvent.setup();
  render(<Harness definition={credentialsDefinition(lookup)} />);
  const input = screen.getByRole('textbox', { name: 'Credentials' });
  await user.click(input);
  await user.keyboard('{ArrowDown}');
  const machine = await screen.findByRole('option', { name: /Demo Machine/ });
  expect(machine).toHaveTextContent('Machine');
  await user.click(machine);
  await user.click(screen.getByRole('option', { name: /Demo Registry/ }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([first, second]),
  );
  expect(lookup).toHaveBeenCalledWith('credentials');
  await user.keyboard('{Escape}{Backspace}');
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([first]),
  );
});

test('credentials restore saved selections while their lookup fails', async () => {
  const saved = { id: 12, name: 'Saved Credential', type: 'Machine' };
  render(
    <Harness
      definition={credentialsDefinition(async () => {
        throw Error('lookup failed');
      })}
      initial={[saved]}
    />,
  );
  await screen.findByRole('button', { name: 'Retry Credentials' });
  expect(screen.getByText('Saved Credential')).toBeVisible();
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([saved]),
  );
});

test('instance groups preserve selection order instead of lookup order', async () => {
  const earlier = { id: 2, name: 'Earlier in lookup' };
  const later = { id: 7, name: 'Later in lookup' };
  const lookup = jest.fn().mockResolvedValue([earlier, later]);
  const user = userEvent.setup();
  render(<Harness definition={instanceGroupsDefinition(lookup)} />);
  await user.click(screen.getByRole('button', { name: 'Open' }));
  await user.click(await screen.findByRole('option', { name: later.name }));
  await user.click(screen.getByRole('option', { name: earlier.name }));
  expect(lookup).toHaveBeenCalledWith('instance_groups');
  expect(screen.getByLabelText('Saved value')).toHaveTextContent(
    JSON.stringify([later, earlier]),
  );
  await user.click(screen.getByRole('option', { name: later.name }));
  await user.click(screen.getByRole('option', { name: earlier.name }));
  expect(screen.getByLabelText('Saved value')).toHaveTextContent('[]');
});
