import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { RequirePermission } from '@backstage/plugin-permission-react';
import {
  createExternalRouteRef,
  NotFoundErrorPage,
  PageBlueprint,
  Progress,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useParams,
  type Params,
} from 'react-router-dom';
import type { RegistrationAccessOptions } from './registrationAccess';
import { useTemplatesPath } from './useTemplatesPath';

const wizardRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.selectedTemplate',
  params: ['namespace', 'templateName'],
});
const templateDetailsRef = createExternalRouteRef({
  defaultTarget: 'catalog.catalogEntity',
  params: ['namespace', 'kind', 'name'],
});
const eeDefinitionsRef = createExternalRouteRef({
  defaultTarget: 'automation-content.eeDefinitions',
});
const controllerPickerRef = createExternalRouteRef({
  defaultTarget: 'automation-content.controllerTemplates',
});
const importRef = createExternalRouteRef({
  defaultTarget: 'catalog-import.importPage',
});
const taskRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.ongoingTask',
  params: ['taskId'],
});
const tasksRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.listTasks',
});

function Redirect({
  resolve,
  eeFilter = false,
  wizard = false,
}: Readonly<{
  resolve: (params: Readonly<Params<string>>) => string | undefined;
  eeFilter?: boolean;
  wizard?: boolean;
}>) {
  const params = useParams();
  const location = useLocation();
  const pathname = resolve(params);
  if (
    !pathname ||
    pathname.replace(/\/+$/, '') === location.pathname.replace(/\/+$/, '')
  ) {
    return <NotFoundErrorPage />;
  }

  let { search } = location;
  let state:
    | { controllerRepository: { registry: string; repository: string } }
    | undefined;
  if (eeFilter) {
    const filters = new URLSearchParams(search);
    filters.delete('filters[type]');
    filters.set('filters[kind]', 'template');
    filters.set('filters[tags]', 'execution-environment');
    search = filters.toString();
  }
  if (wizard) {
    const prefill = location.state?.initialFormData;
    const repo = location.state?.controllerRepository;
    if (
      typeof prefill?.name === 'string' &&
      typeof prefill.image === 'string'
    ) {
      const query = new URLSearchParams(search);
      query.set(
        'formData',
        JSON.stringify({ name: prefill.name, image: prefill.image }),
      );
      search = query.toString();
      if (
        typeof repo?.registry === 'string' &&
        typeof repo.repository === 'string'
      ) {
        state = {
          controllerRepository: {
            registry: repo.registry,
            repository: repo.repository,
          },
        };
      }
    }
  }

  return (
    <Navigate
      replace
      to={{ pathname, search, hash: location.hash }}
      state={state}
    />
  );
}

function CatalogImportRedirect({
  useRegistrationAccess,
  templatesPath,
}: RegistrationAccessOptions & { templatesPath?: string }) {
  const access = useRegistrationAccess();
  const importPage = useRouteRef(importRef);
  if (access.loading) return <Progress />;
  return (
    <RequirePermission permission={catalogEntityCreatePermission}>
      <Redirect
        resolve={() => (access.allowed ? importPage?.() : templatesPath)}
      />
    </RequirePermission>
  );
}

function LegacySelfServiceRedirects({
  useRegistrationAccess,
}: Partial<RegistrationAccessOptions>) {
  const templatesPath = useTemplatesPath();
  const wizard = useRouteRef(wizardRef);
  const templateDetails = useRouteRef(templateDetailsRef);
  const eeDefinitions = useRouteRef(eeDefinitionsRef);
  const controllerPicker = useRouteRef(controllerPickerRef);
  const task = useRouteRef(taskRef);
  const tasks = useRouteRef(tasksRef);
  const { search } = useLocation();
  const catalog = (
    <Redirect
      resolve={() =>
        new URLSearchParams(search).get('create') === 'use-in-controller'
          ? controllerPicker?.()
          : templatesPath
      }
    />
  );
  const registration = useRegistrationAccess ? (
    <CatalogImportRedirect
      useRegistrationAccess={useRegistrationAccess}
      templatesPath={templatesPath}
    />
  ) : (
    <NotFoundErrorPage />
  );

  return (
    <Routes>
      <Route index element={catalog} />
      <Route path="catalog" element={catalog} />
      <Route path="create" element={catalog} />
      <Route path="catalog-import" element={registration} />
      <Route path="register" element={registration} />
      <Route
        path="create/templates/:namespace/:templateName"
        element={
          <Redirect
            wizard
            resolve={({ namespace, templateName }) =>
              namespace && templateName && templatesPath
                ? wizard?.({ namespace, templateName })
                : undefined
            }
          />
        }
      />
      <Route
        path="create/tasks/:taskId"
        element={
          <Redirect
            resolve={({ taskId }) => (taskId ? task?.({ taskId }) : undefined)}
          />
        }
      />
      <Route
        path="create/tasks"
        element={<Redirect resolve={() => tasks?.()} />}
      />
      <Route
        path="catalog/:namespace/:templateName"
        element={
          <Redirect
            resolve={({ namespace, templateName }) =>
              namespace && templateName
                ? templateDetails?.({
                    namespace,
                    kind: 'template',
                    name: templateName,
                  })
                : undefined
            }
          />
        }
      />
      <Route
        path="catalog/:templateName"
        element={
          <Redirect
            resolve={({ templateName }) =>
              eeDefinitions && templateName
                ? `${eeDefinitions().replace(/\/+$/, '')}/${encodeURIComponent(
                    templateName,
                  )}`
                : undefined
            }
          />
        }
      />
      <Route
        path="ee/create"
        element={<Redirect eeFilter resolve={() => templatesPath} />}
      />
      <Route
        path="ee/*"
        element={<Redirect resolve={() => eeDefinitions?.()} />}
      />
      <Route path="*" element={<NotFoundErrorPage />} />
    </Routes>
  );
}

export function createLegacySelfServiceRedirects(
  options: Partial<RegistrationAccessOptions>,
) {
  return PageBlueprint.make({
    name: 'legacy-self-service',
    disabled: true,
    params: {
      path: '/self-service',
      title: 'Self-service bookmarks',
      noHeader: true,
      loader: async () => <LegacySelfServiceRedirects {...options} />,
    },
  });
}
