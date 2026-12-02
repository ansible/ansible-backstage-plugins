import { RequirePermission } from '@backstage/plugin-permission-react';
import { Route, Routes } from 'react-router-dom';
import { executionEnvironmentsViewPermission } from '@ansible/automation-content-common/permissions';
import { EntityCatalogContent } from './CatalogContent';
import { EEDetailsPage } from './EEDetailsPage';
import { EEDefinitionsBoundary } from './EEDefinitionsBoundary';

export function EEDefinitionsTab() {
  return (
    <RequirePermission permission={executionEnvironmentsViewPermission}>
      <EEDefinitionsBoundary>
        <Routes>
          <Route index element={<EntityCatalogContent />} />
          <Route path=":namespace/:templateName" element={<EEDetailsPage />} />
          <Route path=":templateName" element={<EEDetailsPage />} />
        </Routes>
      </EEDefinitionsBoundary>
    </RequirePermission>
  );
}
