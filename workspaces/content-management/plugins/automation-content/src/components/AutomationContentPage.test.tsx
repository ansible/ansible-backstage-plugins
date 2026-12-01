import '@testing-library/jest-dom';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { AutomationContentPage } from './AutomationContentPage';

jest.mock('@backstage/core-components', () => ({
  Breadcrumbs: ({ children }: { children: React.ReactNode }) => (
    <nav>{children}</nav>
  ),
  Content: ({ children }: { children: React.ReactNode }) => (
    <main>{children}</main>
  ),
  ContentHeader: ({
    title,
    children,
  }: {
    title: string;
    children: React.ReactNode;
  }) => (
    <header>
      <h1>{title}</h1>
      {children}
    </header>
  ),
  Header: () => null,
  Page: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
  SupportButton: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
}));

jest.mock('@ansible/portal-plugin-sdk', () => ({
  NotificationProvider: ({ children }: { children: React.ReactNode }) => (
    <>{children}</>
  ),
  NotificationStack: () => null,
  useNotifications: () => ({
    notifications: [],
    removeNotification: jest.fn(),
  }),
}));

jest.mock('./views', () => ({
  OverviewView: ({
    onOpenEnvironment,
  }: {
    onOpenEnvironment: (ref: string) => void;
  }) => (
    <button
      onClick={() => onOpenEnvironment('registry.example/ns/image@sha256:abc')}
    >
      Open environment
    </button>
  ),
  EnvironmentView: ({
    environmentRef,
    onOpenCollection,
  }: {
    environmentRef: string;
    onOpenCollection: (fqcn: string) => void;
  }) => (
    <button onClick={() => onOpenCollection('ansible.builtin')}>
      Environment: {environmentRef}
    </button>
  ),
  CollectionView: ({
    collectionFqcn,
    onOpenItem,
  }: {
    collectionFqcn: string;
    onOpenItem: (fqcn: string) => void;
  }) => (
    <button onClick={() => onOpenItem('ansible.builtin.copy')}>
      Collection: {collectionFqcn}
    </button>
  ),
  ContentItemView: ({ fqcn }: { fqcn: string }) => <p>Item: {fqcn}</p>,
}));

describe('AutomationContentPage', () => {
  it('keeps each drill-down level linkable and returns home from breadcrumbs', () => {
    render(
      <MemoryRouter initialEntries={['/content']}>
        <AutomationContentPage />
      </MemoryRouter>,
    );

    expect(
      screen.getByRole('heading', { name: 'Content' }),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Open environment' }));
    expect(
      screen.getByRole('heading', { name: 'ns/image' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Environment:/ }));
    expect(
      screen.getByRole('heading', { name: 'ansible.builtin' }),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Collection:/ }));
    expect(screen.getByText('Item: ansible.builtin.copy')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Execution environments'));
    expect(
      screen.getByRole('button', { name: 'Open environment' }),
    ).toBeInTheDocument();
  });
});
