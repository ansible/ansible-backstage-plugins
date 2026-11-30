import { useMemo } from 'react';
import { TemplateSyncAction } from './TemplateSyncAction';
import { useLocation, useResolvedPath } from 'react-router-dom';
import {
  BreadcrumbEntry,
  PageLayout,
  PluginHeaderActionBlueprint,
  useRouteRef,
  type PageLayoutProps,
  type ExtensionDefinition,
  useBreadcrumbEntries,
} from '@backstage/frontend-plugin-api';
import { SwappableComponentBlueprint } from '@backstage/plugin-app-react';
import { ButtonLink, Header, PluginHeader } from '@backstage/ui';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import { usePermission } from '@backstage/plugin-permission-react';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';

/** Isolated feasibility proof: keep the stock page loader and all its children. */
function BlueprintHeaderLayout(props: PageLayoutProps) {
  const { title, icon, noHeader, titleLink, headerActions, tabs, children } =
    props;
  const parentPath = useResolvedPath('.').pathname.replace(/\/$/, '');
  const location = useLocation();
  const { items: breadcrumbs } = useBreadcrumbEntries();
  const isTemplates = location.pathname === '/create/templates';
  const proofMode = new URLSearchParams(location.search).get('headerProof');
  const isScaffolderLanding =
    isTemplates || location.pathname === '/create/tasks';
  const resolvedTabs = useMemo(
    () =>
      tabs?.map(tab => ({
        ...tab,
        href: `${
          tab.href.startsWith('/')
            ? tab.href
            : `${parentPath}/${tab.href}`.replace(/\/{2,}/g, '/')
        }?headerProof=${proofMode ?? 'blueprint'}`,
        matchStrategy: 'prefix' as const,
      })),
    [tabs, parentPath, proofMode],
  );
  if (noHeader) return <>{children}</>;
  const content = (
    <>
      <PluginHeader
        title={isScaffolderLanding ? 'Self-Service' : title}
        icon={icon}
        titleLink={titleLink}
        breadcrumbs={isScaffolderLanding ? [] : breadcrumbs}
        tabs={resolvedTabs}
        customActions={headerActions}
      />
      {isTemplates && proofMode === 'blueprint' && (
        <Header
          title="Templates"
          description="Browse available templates. Each template provides a guided experience to get your automation running. Select a template to begin."
        />
      )}
      {children}
    </>
  );
  return title ? (
    <BreadcrumbEntry
      entry={{ label: title, href: titleLink ?? (parentPath || '/') }}
    >
      {content}
    </BreadcrumbEntry>
  ) : (
    content
  );
}

export const headerComparisonExtension: ExtensionDefinition =
  SwappableComponentBlueprint.make({
    name: 'core-page-layout',
    params: define =>
      define({
        component: PageLayout,
        loader: () => BlueprintHeaderLayout,
      }),
  });

function AddTemplateHeaderAction() {
  const { allowed } = usePermission({
    permission: catalogEntityCreatePermission,
  });
  const registerLink = useRouteRef(catalogImportPlugin.routes.importPage);
  return allowed && registerLink ? (
    <ButtonLink href={registerLink()}>Add template</ButtonLink>
  ) : null;
}

/** Uses the real stock registration route, not a simulated click handler. */
export const addTemplateHeaderAction: ExtensionDefinition =
  PluginHeaderActionBlueprint.make({
    name: 'header-proof-register',
    params: { loader: async () => <AddTemplateHeaderAction /> },
  });

function SyncTemplateHeaderAction() {
  const { pathname } = useLocation();
  return pathname === '/create/templates' ? <TemplateSyncAction /> : null;
}

/** Add one action through the supported slot; retain the entire stock list. */
export const syncTemplateHeaderAction: ExtensionDefinition =
  PluginHeaderActionBlueprint.make({
    name: 'header-proof-sync',
    params: { loader: async () => <SyncTemplateHeaderAction /> },
  });
