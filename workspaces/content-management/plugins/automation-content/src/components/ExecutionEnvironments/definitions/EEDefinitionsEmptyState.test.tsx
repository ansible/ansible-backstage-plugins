import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { EEDefinitionsEmptyState } from './EEDefinitionsEmptyState';

let mockCanCreate = true;
let mockTemplates: (() => string) | undefined = () => '/create';
jest.mock('@ansible/portal-extension-host/alpha', () => ({
  usePageAccess: () => ({
    allowed: new Set(mockCanCreate ? ['page:scaffolder'] : []),
    loading: false,
  }),
}));
jest.mock('@backstage/frontend-plugin-api', () => ({
  ...jest.requireActual('@backstage/frontend-plugin-api'),
  useRouteRef: () => mockTemplates,
}));
beforeEach(() => {
  mockCanCreate = true;
  mockTemplates = () => '/create';
});
function view() {
  return render(
    <MemoryRouter>
      <EEDefinitionsEmptyState />
    </MemoryRouter>,
  );
}
it('restores the illustrated onboarding and links to native EE authoring', () => {
  const { container } = view();
  expect(
    screen.getByRole('heading', {
      name: 'No Execution Environment definition files, yet',
    }),
  ).toBeInTheDocument();
  expect(container.querySelector('img')).toHaveAttribute('src');
  const create = screen.getByRole('link', {
    name: 'Create Execution Environment definition file',
  });
  expect(create).toHaveAttribute(
    'href',
    '/create/templates?filters%5Bkind%5D=template&filters%5Btags%5D=execution-environment',
  );
  expect(
    screen.getByRole('link', {
      name: 'How to build and use Execution Environments from definition files',
    }),
  ).toHaveAttribute('rel', 'noopener noreferrer');
});
it.each(['denied', 'unavailable'] as const)(
  'keeps guidance but omits creation when %s',
  condition => {
    if (condition === 'denied') mockCanCreate = false;
    else mockTemplates = undefined;
    view();
    expect(
      screen.queryByRole('link', {
        name: 'Create Execution Environment definition file',
      }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole('heading')).toBeInTheDocument();
  },
);
