import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { useApi, identityApiRef } from '@backstage/core-plugin-api';
import { scaffolderApiRef } from '@backstage/plugin-scaffolder-react';
import { ConfigurableCollections, PortalResourcePicker } from './fields';
import '@testing-library/jest-dom';

jest.mock('@backstage/core-plugin-api', () => ({
  ...jest.requireActual('@backstage/core-plugin-api'),
  useApi: jest.fn(),
}));
function setup(identityToken?: string) {
  const autocomplete = jest.fn().mockResolvedValue({ results: [] });
  const api = { autocomplete };
  const identity = {
    getCredentials: jest.fn().mockResolvedValue({ token: identityToken }),
  };
  const auth = { getAccessToken: jest.fn().mockResolvedValue('test-aap') };
  (useApi as jest.Mock).mockImplementation(ref => {
    if (ref === scaffolderApiRef) return api;
    if (ref === identityApiRef) return identity;
    return auth;
  });
  return { autocomplete, identity };
}
test('collection adapter forwards user identity and catalog filter', async () => {
  const { autocomplete } = setup('test-backstage');
  render(
    <ConfigurableCollections
      {...({ onChange: jest.fn(), formData: [], rawErrors: [] } as any)}
    />,
  );
  await waitFor(() =>
    expect(autocomplete).toHaveBeenCalledWith({
      token: 'test-aap',
      provider: 'portal-catalog',
      resource: 'collections',
      context: {
        searchQuery: 'spec.type=ansible-collection',
        backstageIdentityToken: 'test-backstage',
      },
    }),
  );
});
test('inventory adapter retains the separate AAP provider contract', async () => {
  const { autocomplete, identity } = setup();
  render(
    <PortalResourcePicker
      {...({
        uiSchema: { 'ui:options': { variant: 'aap-inventory' } },
        onChange: jest.fn(),
        rawErrors: [],
      } as any)}
    />,
  );
  await waitFor(() =>
    expect(autocomplete).toHaveBeenCalledWith({
      token: 'test-aap',
      provider: 'aap-api',
      resource: 'inventories',
      context: {},
    }),
  );
  expect(identity.getCredentials).not.toHaveBeenCalled();
});
test('generated inventory form with an empty default can open the choices', async () => {
  const { autocomplete } = setup();
  autocomplete.mockResolvedValue({
    results: [{ id: 42, name: 'Available inventory' }],
  });
  render(
    <PortalResourcePicker
      {...({
        uiSchema: { 'ui:options': { variant: 'aap-inventory' } },
        onChange: jest.fn(),
        formData: {},
      } as any)}
    />,
  );

  const input = screen.getByRole('textbox', { name: 'Inventory' });
  await waitFor(() => expect(autocomplete).toHaveBeenCalled());
  expect(input).toHaveValue('');
  fireEvent.keyDown(input, { key: 'ArrowDown' });
  expect(
    await screen.findByRole('option', { name: 'Available inventory' }),
  ).toBeVisible();
});

test('AAP URL automatically selects the single configured destination', async () => {
  const { autocomplete } = setup();
  const destination = { id: 1, name: 'https://aap.example.test' };
  autocomplete.mockResolvedValue({ results: [destination] });
  const onChange = jest.fn();

  render(
    <PortalResourcePicker
      {...({
        uiSchema: { 'ui:options': { variant: 'aap-url' } },
        onChange,
      } as any)}
    />,
  );

  await waitFor(() => expect(onChange).toHaveBeenCalledWith(destination));
});

test('missing identity prevents catalog lookup and offers safe retry', async () => {
  const { autocomplete } = setup();
  render(
    <ConfigurableCollections
      {...({ onChange: jest.fn(), formData: [], rawErrors: [] } as any)}
    />,
  );
  await screen.findByRole('button', { name: 'Retry Collection' });
  expect(autocomplete).not.toHaveBeenCalled();
});

test.each([
  ['collections', 'portal-catalog', 'collections', []],
  ['aap-inventory', 'aap-api', 'inventories', undefined],
  ['aap-url', 'aap-api', 'aaphostname', undefined],
  ['aap-organization', 'aap-api', 'organizations', undefined],
  ['aap-scm-credential', 'aap-api', 'credentials', undefined],
  ['aap-credentials', 'aap-api', 'credentials', []],
  ['aap-instance-groups', 'aap-api', 'instance_groups', []],
  ['aap-labels', 'aap-api', 'labels', []],
])(
  'one registered field dispatches %s from YAML options',
  async (variant, provider, resource, formData) => {
    const { autocomplete } = setup('test-backstage');
    render(
      <PortalResourcePicker
        {...({
          schema: {},
          uiSchema: { 'ui:options': { variant } },
          onChange: jest.fn(),
          formData,
        } as any)}
      />,
    );
    expect(
      screen.queryAllByRole('region', { name: 'Add collection' }),
    ).toHaveLength(variant === 'collections' ? 1 : 0);
    await waitFor(() =>
      expect(autocomplete).toHaveBeenCalledWith(
        expect.objectContaining({ provider, resource }),
      ),
    );
  },
);

test('unknown YAML variant does not start a request', () => {
  const { autocomplete } = setup('test-backstage');
  render(
    <PortalResourcePicker
      {...({
        uiSchema: { 'ui:options': { variant: 'unknown' } },
        onChange: jest.fn(),
      } as any)}
    />,
  );
  expect(screen.getByRole('alert')).toHaveTextContent(
    'Configure PortalResourcePicker',
  );
  expect(autocomplete).not.toHaveBeenCalled();
});

test.each([1, 123])(
  'generated EE uses only the configured organization %s',
  async organizationId => {
    const { autocomplete } = setup();
    render(
      <PortalResourcePicker
        {...({
          uiSchema: {
            'ui:options': {
              variant: 'aap-execution-environment',
              organizationId,
            },
          },
          onChange: jest.fn(),
          formData: { id: 12, name: 'Saved EE' },
        } as any)}
      />,
    );
    expect(
      screen.queryByRole('region', { name: 'Add collection' }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole('textbox', { name: 'Execution environment' }),
    ).toHaveValue('Saved EE');
    await waitFor(() =>
      expect(autocomplete).toHaveBeenCalledWith(
        expect.objectContaining({
          provider: 'aap-api',
          resource: `execution_environments:${organizationId}`,
        }),
      ),
    );
  },
);

test('missing EE organization leaves the default visible without an unscoped lookup', async () => {
  const { autocomplete } = setup();
  render(
    <PortalResourcePicker
      {...({
        uiSchema: { 'ui:options': { variant: 'aap-execution-environment' } },
        onChange: jest.fn(),
        formData: { id: 12, name: 'Saved EE' },
      } as any)}
    />,
  );
  expect(
    screen.getByRole('textbox', { name: 'Execution environment' }),
  ).toHaveValue('Saved EE');
  expect(
    screen.getByText(
      'Organization is required to load execution environments.',
    ),
  ).toBeVisible();
  await waitFor(() =>
    expect(screen.queryByRole('progressbar')).not.toBeInTheDocument(),
  );
  expect(autocomplete).not.toHaveBeenCalled();
});

test('reloads EE options when the organization changes and ignores a late response', async () => {
  const { autocomplete } = setup();
  let resolveOld!: (data: unknown) => void;
  autocomplete
    .mockReturnValueOnce(
      new Promise(resolve => {
        resolveOld = resolve;
      }),
    )
    .mockResolvedValueOnce({ results: [{ id: 2, name: 'New EE' }] });
  const field = (organizationId?: number) => (
    <PortalResourcePicker
      {...({
        schema: {},
        uiSchema: {
          'ui:options': {
            variant: 'aap-execution-environment',
            organizationId,
          },
        },
        onChange: jest.fn(),
      } as any)}
    />
  );
  const view = render(field());
  view.rerender(field(1));
  await waitFor(() =>
    expect(autocomplete).toHaveBeenCalledWith(
      expect.objectContaining({ resource: 'execution_environments:1' }),
    ),
  );
  view.rerender(field(2));
  await waitFor(() =>
    expect(autocomplete).toHaveBeenCalledWith(
      expect.objectContaining({ resource: 'execution_environments:2' }),
    ),
  );
  await act(async () => {
    resolveOld({ results: [{ id: 1, name: 'Old EE' }] });
  });
  fireEvent.click(screen.getByRole('button', { name: 'Open' }));
  expect(await screen.findByText('New EE')).toBeVisible();
  expect(screen.queryByText('Old EE')).toBeNull();
});
