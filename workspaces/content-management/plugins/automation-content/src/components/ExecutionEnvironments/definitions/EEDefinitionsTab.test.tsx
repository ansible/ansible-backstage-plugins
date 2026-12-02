import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import type { PropsWithChildren } from 'react';

jest.mock('@backstage/plugin-permission-react', () => ({
  RequirePermission: ({ children }: PropsWithChildren) => <>{children}</>,
}));
jest.mock('./CatalogContent', () => ({
  EntityCatalogContent: () => <div>Saved definition catalog</div>,
}));
jest.mock('./EEDetailsPage', () => ({
  EEDetailsPage: () => <div>Saved definition detail</div>,
}));

import { EEDefinitionsTab } from './EEDefinitionsTab';

describe('EEDefinitionsTab', () => {
  it('renders the definition catalog at the sub-page root', () => {
    render(
      <MemoryRouter initialEntries={['/content/ee/definitions']}>
        <Routes>
          <Route
            path="/content/ee/definitions/*"
            element={<EEDefinitionsTab />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Saved definition catalog')).toBeInTheDocument();
  });

  it('routes definition names to the detail page', () => {
    render(
      <MemoryRouter initialEntries={['/content/ee/definitions/ee-saved']}>
        <Routes>
          <Route
            path="/content/ee/definitions/*"
            element={<EEDefinitionsTab />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText('Saved definition detail')).toBeInTheDocument();
  });
});
