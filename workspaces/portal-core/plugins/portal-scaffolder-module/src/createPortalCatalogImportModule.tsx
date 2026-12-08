import {
  createFrontendModule,
  NotFoundErrorPage,
  PluginWrapperBlueprint,
  Progress,
  useAppNode,
} from '@backstage/frontend-plugin-api';
import type { ReactNode } from 'react';
import { Navigate } from 'react-router-dom';
import type { RegistrationAccessOptions } from './registrationAccess';
import { useTemplatesPath } from './useTemplatesPath';

/** Gate the stock Catalog Import page with the source host's registration check. */
export function createPortalCatalogImportModule({
  useRegistrationAccess,
}: RegistrationAccessOptions) {
  function RequireRegistrationAccess({
    children,
  }: {
    readonly children: ReactNode;
  }) {
    const node = useAppNode();
    if (node?.spec.id !== 'page:catalog-import') return <>{children}</>;
    return <CatalogImportAccess>{children}</CatalogImportAccess>;
  }

  function CatalogImportAccess({ children }: { readonly children: ReactNode }) {
    const { allowed, loading } = useRegistrationAccess();
    const templatesPath = useTemplatesPath();

    if (loading) return <Progress />;
    if (allowed) return <>{children}</>;
    return templatesPath ? (
      <Navigate to={templatesPath} replace />
    ) : (
      <NotFoundErrorPage />
    );
  }

  return createFrontendModule({
    pluginId: 'catalog-import',
    extensions: [
      PluginWrapperBlueprint.make({
        name: 'portal-registration-access',
        params: defineParams =>
          defineParams({
            loader: () =>
              Promise.resolve({ component: RequireRegistrationAccess }),
          }),
      }),
    ],
  });
}
