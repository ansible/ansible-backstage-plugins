import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
} from 'react-router-dom';
import {
  appTreeApiRef,
  coreExtensionData,
  createExternalRouteRef,
  useApi,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { templatesViewPermission } from './permissionRequests';
import type { ScaffolderFieldDescriptor } from '@ansible/portal-extension-api/alpha';
import { NativeScaffolderFields } from '@ansible/portal-extension-host/alpha';
import { CreateTask } from './CreateTask/CreateTask';
import { formExtraFields } from './CreateTask/formExtraFields';
import { TemplatesRoutesPage } from './Home';
import { CatalogImportRedirect } from './CatalogImport/CatalogImportRedirect';
import {
  eeTemplateCatalogPath,
  nativeScaffolderTemplateRouteRef,
} from '../routes';
import type { controllerTemplateNavigationState } from './controllerTemplateSource';

const reservedLegacyFieldNames = formExtraFields.map(field => field.name);
const catalogImportRouteRef = createExternalRouteRef({
  defaultTarget: 'catalog-import.importPage',
});

function NativeCatalogImportRedirect() {
  const importRoute = useRouteRef(catalogImportRouteRef);
  return <CatalogImportRedirect to={importRoute?.()} />;
}

type WizardProps = Readonly<{
  declarations: readonly ScaffolderFieldDescriptor[];
}>;

function PortalTemplateWizard({ declarations }: WizardProps) {
  const { state } = useLocation();
  const { namespace, templateName } = useParams();
  const { tree } = useApi(appTreeApiRef).getTree();
  // The sub-route can resolve from /create even when the Templates tab is off.
  const nativeTemplatesPath = tree.nodes
    .get('sub-page:scaffolder/templates')
    ?.instance?.getData(coreExtensionData.routePath);
  const nativeTemplateRoute = useRouteRef(nativeScaffolderTemplateRouteRef);
  const source = state as ReturnType<
    typeof controllerTemplateNavigationState
  > | null;
  const { name, image } = source?.initialFormData ?? {};

  if (
    nativeTemplatesPath !== undefined &&
    nativeTemplateRoute &&
    namespace &&
    templateName &&
    typeof name === 'string' &&
    name &&
    typeof image === 'string' &&
    image
  ) {
    // The native stepper reads its initial form values from the URL query.
    const query = new URLSearchParams({
      formData: JSON.stringify({ name, image }),
    });
    return (
      <Navigate
        to={{
          pathname: nativeTemplateRoute({ namespace, templateName }),
          search: query.toString(),
        }}
        state={{ controllerRepository: source?.controllerRepository }}
        replace
      />
    );
  }

  return (
    <NativeScaffolderFields
      declarations={declarations}
      reservedNames={reservedLegacyFieldNames}
    >
      {fields => <CreateTask nativeFields={fields} />}
    </NativeScaffolderFields>
  );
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
export function NativeScaffolderPage({ declarations }: WizardProps) {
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
            <PortalTemplateWizard declarations={declarations} />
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
