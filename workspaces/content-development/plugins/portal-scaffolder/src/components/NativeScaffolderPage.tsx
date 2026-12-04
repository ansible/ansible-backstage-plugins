import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { templatesViewPermission } from './permissionRequests';
import type { ScaffolderFieldDescriptor } from '@ansible/portal-extension-api/alpha';
import { NativeScaffolderFields } from '@ansible/portal-extension-host/alpha';
import {
  createExternalRouteRef,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { CreateTask } from './CreateTask/CreateTask';
import { formExtraFields } from './CreateTask/formExtraFields';
import { TemplatesRoutesPage } from './Home';
import { CatalogImportRedirect } from './CatalogImport/CatalogImportRedirect';
import { eeTemplateCatalogPath } from '../routes';

const reservedLegacyFieldNames = formExtraFields.map(field => field.name);
const catalogImportRouteRef = createExternalRouteRef({
  defaultTarget: 'catalog-import.importPage',
});

function NativeCatalogImportRedirect() {
  const importRoute = useRouteRef(catalogImportRouteRef);
  return <CatalogImportRedirect to={importRoute?.()} />;
}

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
      <Route path="catalog-import" element={<NativeCatalogImportRedirect />} />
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
      <Route
        path="*"
        element={<TemplatesRoutesPage legacyRegistration={false} />}
      />
    </Routes>
  );
}
