import '@testing-library/jest-dom';
import { TestApiProvider } from '@backstage/test-utils';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { automationContentApiRef, IncompleteEEListError } from '../api';
import {
  CollectionView,
  ContentItemView,
  EnvironmentView,
  OverviewView,
} from './views';

jest.mock('@backstage/core-components', () => {
  const actual = jest.requireActual('@backstage/core-components');
  return {
    ...actual,
    Table: ({ columns, data, onRowClick }: any) => (
      <div>
        {data.map((row: any, rowIndex: number) => (
          <div key={rowIndex}>
            <button onClick={event => onRowClick?.(event, row)}>
              Open row
            </button>
            {columns.map((column: any, columnIndex: number) => (
              <div key={columnIndex}>{column.render(row)}</div>
            ))}
          </div>
        ))}
      </div>
    ),
  };
});

jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useTranslationRef: () => ({ t: (key: string) => key }),
}));

jest.mock('@ansible/portal-plugin-sdk', () => ({
  ...jest.requireActual('@ansible/portal-plugin-sdk'),
  useNotifications: () => ({ showNotification: jest.fn() }),
  SkeletonLoader: () => <div>Loading</div>,
}));

jest.mock('../useContentPermission', () => ({
  useContentPermission: () => 'allowed',
}));

const environment = {
  ref: 'registry.example/namespace/image@sha256:abc',
  registry: 'local',
  repository: 'namespace/image',
  digest: 'sha256:abc1234567890',
  tags: ['latest'],
  pullReference: 'registry.example/namespace/image:latest',
  contentsKnown: true,
  enumeration: {
    status: 'complete' as const,
    source: 'build-time-manifest' as const,
    ansibleCore: '2.17',
  },
  collections: [],
};

function renderWithApi(ui: React.ReactNode, api: Record<string, unknown>) {
  return render(
    <TestApiProvider apis={[[automationContentApiRef, api] as any]}>
      {ui}
    </TestApiProvider>,
  );
}

describe('execution environment overview', () => {
  it('renders inventory and registry details and opens a selected image', async () => {
    const onOpenEnvironment = jest.fn();
    renderWithApi(<OverviewView onOpenEnvironment={onOpenEnvironment} />, {
      listExecutionEnvironments: async () => [
        {
          ...environment,
          counts: { collections: 2, plugins: 1, edaPlugins: 1 },
        },
      ],
      getRegistryStatus: async () => ({
        manualSyncEnabled: false,
        items: [
          {
            name: 'local',
            url: 'https://registry.example',
            capabilities: {
              referrers: 'native',
              catalogEnumeration: true,
              tagPagination: true,
              delete: 'manifest',
              notifications: 'webhook',
              auth: ['token'],
            },
          },
        ],
      }),
    });

    expect(await screen.findByText('namespace/image')).toBeInTheDocument();
    expect(screen.getByText('2 collections')).toBeInTheDocument();
    expect(screen.getByText('1 EDA')).toBeInTheDocument();
    expect(screen.getByText('build-time manifest')).toBeInTheDocument();
    expect(screen.getByText('referrers: native')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open row' }));
    expect(onOpenEnvironment).toHaveBeenCalledWith(environment.ref);
  });

  it('offers retry when only a partial inventory is available', async () => {
    const partial = new IncompleteEEListError(
      [environment],
      new Error('offline'),
    );
    const api = {
      listExecutionEnvironments: jest.fn().mockRejectedValue(partial),
      getRegistryStatus: async () => ({ items: [] }),
    };
    renderWithApi(<OverviewView onOpenEnvironment={jest.fn()} />, api);

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Showing 1 images',
    );
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() =>
      expect(api.listExecutionEnvironments).toHaveBeenCalledTimes(2),
    );
  });
});

describe('execution environment contents', () => {
  it('renders an image and its collections and opens a selected collection', async () => {
    const onOpenCollection = jest.fn();
    renderWithApi(
      <EnvironmentView
        environmentRef={environment.ref}
        onOpenCollection={onOpenCollection}
      />,
      {
        getExecutionEnvironment: async () => ({
          ...environment,
          lastReconciledAt: '2026-12-01T10:00:00.000Z',
        }),
        getContents: async () => ({
          enumeration: { source: 'build-time-manifest' },
          collections: [
            {
              fqcn: 'ansible.builtin',
              version: '1.0.0',
              counts: { plugins: 4, roles: 2 },
            },
          ],
        }),
      },
    );

    expect(
      await screen.findByText('registry.example/namespace/image:latest'),
    ).toBeInTheDocument();
    expect(screen.getByText('ansible.builtin')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open row' }));
    expect(onOpenCollection).toHaveBeenCalledWith('ansible.builtin');
  });
});

describe('collection content', () => {
  it('filters items and renders their type counts', async () => {
    const searchContentItems = jest.fn(async () => ({
      totalItems: 2,
      items: [
        {
          fqcn: 'ansible.builtin.copy',
          type: 'module',
          collection: 'ansible.builtin',
          collectionVersion: '1.0.0',
          name: 'copy',
          shortDescription: 'Copy files',
          versionAdded: '2.0',
        },
        {
          fqcn: 'ansible.builtin.template',
          type: 'module',
          collection: 'ansible.builtin',
          collectionVersion: '1.0.0',
          name: 'template',
        },
      ],
    }));
    renderWithApi(
      <CollectionView
        environmentRef={environment.ref}
        collectionFqcn="ansible.builtin"
        onOpenItem={jest.fn()}
      />,
      { searchContentItems },
    );

    expect(await screen.findByText('ansible.builtin.copy')).toBeInTheDocument();
    expect(screen.getByText('2 module')).toBeInTheDocument();
    fireEvent.click(screen.getByText('2 module'));
    await waitFor(() => expect(searchContentItems).toHaveBeenCalledTimes(2));
    expect(searchContentItems).toHaveBeenLastCalledWith({
      type: 'module',
      in: environment.ref,
      collection: 'ansible.builtin',
      limit: 500,
    });
  });
});

describe('content item documentation', () => {
  it('renders normalized metadata, nested options, examples, returns, and providers', async () => {
    renderWithApi(
      <ContentItemView
        environmentRef={environment.ref}
        fqcn="ansible.builtin.copy"
      />,
      {
        getContentItem: async () => ({
          fqcn: 'ansible.builtin.copy',
          name: 'copy',
          type: 'module',
          collection: 'ansible.builtin',
          collectionVersion: '1.0.0',
          description: ['Copies', 3, false, null],
          author: ['Ansible'],
          providedBy: ['registry/image'],
          shortDescription: 'Copy files',
          versionAdded: '2.0',
          options: {
            src: {
              type: 'str',
              required: true,
              choices: ['file', 'directory'],
              default: 'file',
              description: ['Source path'],
              suboptions: { nested: { type: 'bool', default: true } },
            },
          },
          examples: '- name: copy',
          returns: { changed: { type: 'bool' } },
          enumeration: { source: 'build-time-manifest', ansibleCore: '2.17' },
        }),
      },
    );

    expect(await screen.findByText('Copies 3 false')).toBeInTheDocument();
    expect(screen.getByText('Ansible')).toBeInTheDocument();
    expect(
      screen.getByText('choices: file | directory default: file'),
    ).toBeInTheDocument();
    expect(screen.getByText('nested')).toBeInTheDocument();
    expect(screen.getByText('- name: copy')).toBeInTheDocument();
    expect(screen.getByText(/"changed"/)).toBeInTheDocument();
    expect(screen.getByText('registry/image')).toBeInTheDocument();
  });
});
