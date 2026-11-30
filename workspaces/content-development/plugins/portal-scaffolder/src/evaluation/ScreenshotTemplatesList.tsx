import { isUnifiedHeaderProof, unifiedHeaderMode } from './UnifiedHeaderProof';
import { type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { compatWrapper } from '@backstage/core-compat-api';
import {
  coreExtensionData,
  type ExtensionDefinition,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import { Content, ContentHeader, DocsIcon } from '@backstage/core-components';
import {
  CatalogFilterLayout,
  EntityKindPicker,
  EntityListProvider,
  EntityOwnerPicker,
  EntitySearchBar,
  EntityTagPicker,
  UserListPicker,
} from '@backstage/plugin-catalog-react';
import {
  TemplateCategoryPicker,
  TemplateGroups,
} from '@backstage/plugin-scaffolder-react/alpha';
import { buildTechDocsURL } from '@backstage/plugin-techdocs-react';
import { usePermission } from '@backstage/plugin-permission-react';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import { Alert, ButtonLink, Flex } from '@backstage/ui';
import { TemplateSyncAction } from './TemplateSyncAction';

function ScreenshotTemplatesList({
  stockContent,
}: {
  stockContent: ReactNode;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const templateRoute = useRouteRef(scaffolderPlugin.routes.selectedTemplate);
  const registrationRoute = useRouteRef(catalogImportPlugin.routes.importPage);
  const docsRoute = useRouteRef(scaffolderPlugin.externalRoutes.viewTechDoc);
  const { allowed: canRegister } = usePermission({
    permission: catalogEntityCreatePermission,
  });

  // Keep the original stock wizard, fields, secrets and nested routes intact.
  if (location.pathname.replace(/\/$/, '') !== '/create/templates')
    return <>{stockContent}</>;

  if (!templateRoute)
    return (
      <Alert status="danger" title="Stock template route is unavailable" />
    );

  return (
    <EntityListProvider>
      <Content>
        {!isUnifiedHeaderProof() && (
          <ContentHeader description="Browse available templates. Each template provides a guided experience to get your automation running. Select a template to begin.">
            <Flex gap="3" align="center">
              <TemplateSyncAction />
              {canRegister && registrationRoute && (
                <ButtonLink variant="secondary" href={registrationRoute()}>
                  Add template
                </ButtonLink>
              )}
            </Flex>
          </ContentHeader>
        )}
        <CatalogFilterLayout>
          <CatalogFilterLayout.Filters>
            <EntitySearchBar />
            <EntityKindPicker initialFilter="template" hidden />
            <UserListPicker
              initialFilter="all"
              availableFilters={['all', 'starred']}
            />
            <TemplateCategoryPicker />
            <EntityTagPicker />
            <EntityOwnerPicker />
          </CatalogFilterLayout.Filters>
          <CatalogFilterLayout.Content>
            <TemplateGroups
              groups={[
                {
                  title: isUnifiedHeaderProof() ? null : 'Templates',
                  filter: () => true,
                },
              ]}
              onTemplateSelected={template =>
                navigate(
                  `${templateRoute({
                    namespace: template.metadata.namespace ?? 'default',
                    templateName: template.metadata.name,
                  })}?headerProof=${unifiedHeaderMode() ?? 'screenshot'}`,
                )
              }
              additionalLinksForEntity={template => {
                const annotations = template.metadata.annotations ?? {};
                if (
                  !docsRoute ||
                  !(
                    annotations['backstage.io/techdocs-ref'] ||
                    annotations['backstage.io/techdocs-entity']
                  )
                )
                  return [];
                const url = buildTechDocsURL(template, docsRoute);
                return url
                  ? [{ icon: DocsIcon, text: 'View TechDocs', url }]
                  : [];
              }}
            />
          </CatalogFilterLayout.Content>
        </CatalogFilterLayout>
      </Content>
    </EntityListProvider>
  );
}

/** Comparison only: Portal now owns the list composition, not the stock card or wizard. */
export const screenshotTemplatesSubPage: ExtensionDefinition = scaffolderPlugin
  .getExtension('sub-page:scaffolder/templates')
  .override({
    *factory(originalFactory) {
      const original = originalFactory();
      yield coreExtensionData.routePath(
        original.get(coreExtensionData.routePath),
      );
      yield coreExtensionData.title(original.get(coreExtensionData.title));
      yield coreExtensionData.reactElement(
        compatWrapper(
          <ScreenshotTemplatesList
            stockContent={original.get(coreExtensionData.reactElement)}
          />,
        ),
      );
    },
  });
