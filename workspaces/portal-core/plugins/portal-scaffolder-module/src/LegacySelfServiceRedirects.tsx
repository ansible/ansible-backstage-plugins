import {
  legacyScaffolderRedirectDataRef,
  type LegacyScaffolderRedirect,
} from '@ansible/portal-extension-api/alpha';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { RequirePermission } from '@backstage/plugin-permission-react';
import {
  createExtensionInput,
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
import {
  type RegistrationAccessOptions,
  useUnrestrictedRegistrationAccess,
} from './registrationAccess';
import { useTemplatesPath } from './useTemplatesPath';

const wizardRef = createExternalRouteRef({
  defaultTarget: 'scaffolder.selectedTemplate',
  params: ['namespace', 'templateName'],
});
const templateDetailsRef = createExternalRouteRef({
  defaultTarget: 'catalog.catalogEntity',
  params: ['namespace', 'kind', 'name'],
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

function stripTrailingSlashes(path: string) {
  let end = path.length;
  while (path[end - 1] === '/') end -= 1;
  return path.slice(0, end);
}

function Redirect({
  pathname,
  search,
  state,
}: Readonly<{ pathname?: string; search?: string; state?: unknown }>) {
  const location = useLocation();
  if (
    !pathname ||
    !pathname.startsWith('/') ||
    pathname.startsWith('//') ||
    stripTrailingSlashes(pathname) === stripTrailingSlashes(location.pathname)
  ) {
    return <NotFoundErrorPage />;
  }

  return (
    <Navigate
      replace
      to={{ pathname, search: search ?? location.search, hash: location.hash }}
      state={state}
    />
  );
}

function ParamRedirect({
  resolve,
}: Readonly<{
  resolve: (params: Readonly<Params<string>>) => string | undefined;
}>) {
  return <Redirect pathname={resolve(useParams())} />;
}

function WizardRedirect({
  resolve,
  redirects,
}: Readonly<{
  resolve: (params: Readonly<Params<string>>) => string | undefined;
  redirects: readonly LegacyScaffolderRedirect[];
}>) {
  const pathname = resolve(useParams());
  const { search, state } = useLocation();

  for (const contribution of redirects) {
    const handoff = contribution.wizard?.({ search, state });
    if (handoff) return <Redirect pathname={pathname} {...handoff} />;
  }

  return <Redirect pathname={pathname} />;
}

function CatalogImportRedirect({
  useRegistrationAccess = useUnrestrictedRegistrationAccess,
  templatesPath,
}: Readonly<Partial<RegistrationAccessOptions> & { templatesPath?: string }>) {
  const access = useRegistrationAccess();
  const importPage = useRouteRef(importRef);
  if (access.loading) return <Progress />;
  return (
    <RequirePermission permission={catalogEntityCreatePermission}>
      <Redirect pathname={access.allowed ? importPage?.() : templatesPath} />
    </RequirePermission>
  );
}

function LegacySelfServiceRedirects({
  useRegistrationAccess,
  redirects,
}: Readonly<
  Partial<RegistrationAccessOptions> & {
    redirects: readonly LegacyScaffolderRedirect[];
  }
>) {
  const templatesPath = useTemplatesPath();
  const wizard = useRouteRef(wizardRef);
  const templateDetails = useRouteRef(templateDetailsRef);
  const task = useRouteRef(taskRef);
  const tasks = useRouteRef(tasksRef);
  const { search } = useLocation();
  const TemplatesOverride = redirects.find(contribution =>
    contribution.templates?.matches(search),
  )?.templates?.component;
  const props = { templatesPath, Redirect };
  const catalog = TemplatesOverride ? (
    <TemplatesOverride {...props} />
  ) : (
    <Redirect pathname={templatesPath} />
  );
  const registration = (
    <CatalogImportRedirect
      useRegistrationAccess={useRegistrationAccess}
      templatesPath={templatesPath}
    />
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
          <WizardRedirect
            redirects={redirects}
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
          <ParamRedirect
            resolve={({ taskId }) => (taskId ? task?.({ taskId }) : undefined)}
          />
        }
      />
      <Route path="create/tasks" element={<Redirect pathname={tasks?.()} />} />
      <Route
        path="catalog/:namespace/:templateName"
        element={
          <ParamRedirect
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
      {redirects.flatMap(contribution =>
        (contribution.routes ?? []).map(({ path, component: Component }) => (
          <Route key={path} path={path} element={<Component {...props} />} />
        )),
      )}
      <Route path="*" element={<NotFoundErrorPage />} />
    </Routes>
  );
}

export function createLegacySelfServiceRedirects(
  options: Partial<RegistrationAccessOptions>,
) {
  return PageBlueprint.makeWithOverrides({
    name: 'legacy-self-service',
    disabled: true,
    inputs: {
      redirects: createExtensionInput([legacyScaffolderRedirectDataRef]),
    },
    factory(originalFactory, { inputs }) {
      const redirects = inputs.redirects.map(input =>
        input.get(legacyScaffolderRedirectDataRef),
      );
      return originalFactory({
        path: '/self-service',
        title: 'Self-service bookmarks',
        noHeader: true,
        loader: () =>
          Promise.resolve(
            <LegacySelfServiceRedirects {...options} redirects={redirects} />,
          ),
      });
    },
  });
}
