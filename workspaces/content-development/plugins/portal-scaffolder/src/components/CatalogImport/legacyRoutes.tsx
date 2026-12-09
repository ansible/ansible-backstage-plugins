import { CatalogImportPage } from '@backstage/plugin-catalog-import';
import { Route } from 'react-router-dom';
import {
  legacyCatalogImportPath,
  legacyCatalogImportRoute,
} from '../../routes';
import { CatalogImportRedirect } from './CatalogImportRedirect';
import { RequireCatalogImportAccess } from './RequireCatalogImportAccess';

export const legacyCatalogImportRoutes = (
  <>
    <Route
      path="catalog-import"
      element={<CatalogImportRedirect to={legacyCatalogImportPath} />}
    />
    <Route
      path={legacyCatalogImportRoute}
      element={
        <RequireCatalogImportAccess>
          <CatalogImportPage />
        </RequireCatalogImportAccess>
      }
    />
  </>
);
