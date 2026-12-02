import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { templatesViewPermission } from './permissionRequests';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import type { ScaffolderFieldDescriptor } from '@ansible/portal-extension-api/alpha';
import { NativeScaffolderFields } from '@ansible/portal-extension-host/alpha';
import { CreateTask } from './CreateTask/CreateTask';
import { formExtraFields } from './CreateTask/formExtraFields';
import { TemplatesRoutesPage } from './Home';
import { CatalogImport } from './CatalogImport';
import { RequireSuperuser } from './CatalogImport/RequireSuperuser';
import { eeTemplateCatalogPath } from '../routes';

const reservedLegacyFieldNames = formExtraFields.map(field => field.name);

function LegacyEEDefinitionsRedirect(): JSX.Element {
  const { search, hash } = useLocation();
  return (
    <Navigate
      to={{ pathname: '/content/ee/definitions', search, hash }}
      replace
    />
  );
}

function LegacyEEDetailRedirect(): JSX.Element {
  const { templateName } = useParams<{ templateName: string }>();
  const { search, hash } = useLocation();
  return (
    <Navigate
      to={{ pathname: `/content/ee/definitions/${templateName}`, search, hash }}
      replace
    />
  );
}

/** Render the native scaffolder with host-provided fields, APIs and notification boundaries. */
export function NativeScaffolderPage({
  declarations,
}: Readonly<{
  declarations: readonly ScaffolderFieldDescriptor[];
}>) {
  return (
    <Routes>
      <Route
        path="ee/create"
        element={<Navigate to={eeTemplateCatalogPath} replace />}
      />
      <Route path="ee/*" element={<LegacyEEDefinitionsRedirect />} />
      <Route
        path="catalog/:templateName"
        element={<LegacyEEDetailRedirect />}
      />
      <Route
        path="catalog-import"
        element={
          <RequirePermission permission={catalogEntityCreatePermission}>
            <RequireSuperuser>
              <CatalogImport />
            </RequireSuperuser>
          </RequirePermission>
        }
      />
      <Route
        path="create/templates/:namespace/:templateName"
        element={
          <RequirePermission permission={templatesViewPermission}>
            <NativeScaffolderFields
              declarations={declarations}
              reservedNames={reservedLegacyFieldNames}
            >
              {fields => <CreateTask nativeFields={fields} />}
            </NativeScaffolderFields>
          </RequirePermission>
        }
      />
      <Route path="*" element={<TemplatesRoutesPage />} />
    </Routes>
  );
}
