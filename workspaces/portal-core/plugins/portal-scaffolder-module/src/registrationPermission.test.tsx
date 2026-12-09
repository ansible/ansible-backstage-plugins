import { screen } from '@testing-library/react';
import { mockApis, renderTestApp } from '@backstage/frontend-test-utils';
import catalogPlugin from '@backstage/plugin-catalog/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import { createPortalCatalogImportModule } from './index';

// The stock usePermission hook shares its decision cache within a test file.
it('keeps the stock Catalog Import permission check when the host grants access', async () => {
  await renderTestApp({
    features: [
      catalogPlugin,
      catalogImportPlugin,
      createPortalCatalogImportModule({
        useRegistrationAccess: () => ({ allowed: true, loading: false }),
      }),
    ],
    initialRouteEntries: ['/catalog-import'],
    apis: [mockApis.permission({ authorize: 'DENY' })],
  });
  expect(await screen.findByText('ERROR 404: PAGE NOT FOUND')).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Analyze' })).toBeNull();
}, 10_000);
