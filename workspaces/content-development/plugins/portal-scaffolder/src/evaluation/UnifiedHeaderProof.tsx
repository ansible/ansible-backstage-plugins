import { StockEntityActionItems } from './StockEntityActionsBridge';
import { type ReactNode, useState } from 'react';
import { useLocation, useResolvedPath } from 'react-router-dom';
import {
  PageLayout,
  type PageLayoutProps,
  type ExtensionDefinition,
  useRouteRef,
} from '@backstage/frontend-plugin-api';
import { SwappableComponentBlueprint } from '@backstage/plugin-app-react';
import {
  EntityHeaderLayoutBlueprint,
  type EntityHeaderLayoutProps,
} from '@backstage/plugin-catalog-react/alpha';
import {
  useAsyncEntity,
  useEntityPresentation,
  useStarredEntity,
} from '@backstage/plugin-catalog-react';
import { alertApiRef, useApi } from '@backstage/core-plugin-api';
import { usePermission } from '@backstage/plugin-permission-react';
import { catalogEntityCreatePermission } from '@backstage/plugin-catalog-common/alpha';
import catalogImportPlugin from '@backstage/plugin-catalog-import/alpha';
import scaffolderPlugin from '@backstage/plugin-scaffolder/alpha';
import { SyncDialog, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import {
  Button,
  ButtonLink,
  Box,
  Flex,
  Header,
  PluginHeader,
  MenuTrigger,
  Menu,
  Text,
} from '@backstage/ui';

import { TemplateSyncAction } from './TemplateSyncAction';

export const templateDescription =
  'Browse available templates. Each template provides a guided experience to get your automation running. Select a template to begin.';
export const repositoryDescription =
  'Browse Git repositories from your connected Ansible content sources. Sync to discover repositories that contain Ansible collections.';

const initialHeaderMode = new URLSearchParams(window.location.search).get(
  'headerProof',
);

export function unifiedHeaderMode() {
  return (
    new URLSearchParams(window.location.search).get('headerProof') ??
    initialHeaderMode
  );
}
export function isUnifiedHeaderProof() {
  return ['unified-bui', 'unified-hybrid'].includes(unifiedHeaderMode() ?? '');
}

/** Real existing content-sync dialog, kept closed during header verification. */
function RepositorySyncAction() {
  const [open, setOpen] = useState(false);
  const { isSuperuser, loading } = useIsSuperuser();
  const alerts = useApi(alertApiRef);
  return (
    <>
      <Button
        variant="secondary"
        isDisabled={loading || !isSuperuser}
        onPress={() => setOpen(true)}
      >
        Sync
      </Button>
      {open && (
        <SyncDialog
          open
          onClose={() => setOpen(false)}
          showNotification={notification =>
            alerts.post({ message: notification.title, severity: 'info' })
          }
        />
      )}
    </>
  );
}

function TemplateActions() {
  const register = useRouteRef(catalogImportPlugin.routes.importPage);
  const { allowed } = usePermission({
    permission: catalogEntityCreatePermission,
  });
  return (
    <Flex gap="3" align="center">
      <TemplateSyncAction />
      {allowed && register && (
        <ButtonLink href={register()} variant="primary">
          Add template
        </ButtonLink>
      )}
    </Flex>
  );
}

function RepositoryActions() {
  const templates = useRouteRef(scaffolderPlugin.routes.root);
  return (
    <Flex gap="3" align="center">
      <RepositorySyncAction />
      {templates && (
        <ButtonLink
          href={`${templates()}/templates?headerProof=${unifiedHeaderMode()}&filters%5Btags%5D=git-repository`}
          variant="primary"
        >
          Create
        </ButtonLink>
      )}
    </Flex>
  );
}

type HeaderTabs = NonNullable<Parameters<typeof PluginHeader>[0]['tabs']>;

/** Two arrangements, both built from public stock components; no page CSS. */
export function ComparedHeader({
  title,
  bodyTitle,
  description,
  tabs,
  actions,
  breadcrumbs,
}: {
  title: string;
  bodyTitle?: string;
  description?: string;
  tabs?: HeaderTabs;
  actions?: ReactNode;
  breadcrumbs?: Array<{ label: string; href: string }>;
}) {
  if (unifiedHeaderMode() === 'unified-hybrid') {
    if (breadcrumbs?.length) {
      return (
        <>
          <PluginHeader title={title} />
          <Header
            title={breadcrumbs[breadcrumbs.length - 1].label}
            tabs={tabs}
            customActions={actions}
          />
        </>
      );
    }
    return (
      <>
        <Header
          title={title}
          tabs={tabs}
          breadcrumbs={breadcrumbs?.filter(
            (b): b is { label: string; href: string } => Boolean(b.href),
          )}
        />
        {(description || actions) && (
          <Box px="4" py="4">
            <Flex
              direction={{ initial: 'column', md: 'row' }}
              gap="4"
              align={{ initial: 'stretch', md: 'center' }}
            >
              {description && (
                <Box grow basis={{ initial: 'auto', md: '0px' }} minWidth="0">
                  <Text as="p" variant="body-medium" color="secondary">
                    {description}
                  </Text>
                </Box>
              )}
              {actions && <Box shrink={false}>{actions}</Box>}
            </Flex>
          </Box>
        )}
      </>
    );
  }
  return (
    <>
      <PluginHeader
        title={title}
        breadcrumbs={breadcrumbs}
        tabs={tabs}
        customActions={actions}
      />
      {bodyTitle && <Header title={bodyTitle} description={description} />}
    </>
  );
}

function UnifiedPageLayout(props: PageLayoutProps) {
  const { pathname } = useLocation();
  const parentPath = useResolvedPath('.').pathname.replace(/\/$/, '');
  // The catalog entity-header-layout contribution below owns its one header.
  if (props.noHeader) return <>{props.children}</>;
  if (/^\/catalog\/[^/]+\/[^/]+\/[^/]+/.test(pathname)) {
    return unifiedHeaderMode() === 'unified-hybrid' ? (
      <>
        <PluginHeader
          title="Git Repositories"
          titleLink="/catalog?catalogProof=stock&headerProof=unified-hybrid"
        />
        {props.children}
      </>
    ) : (
      <>{props.children}</>
    );
  }
  const templates = pathname === '/create/templates';
  const catalog = pathname === '/catalog';
  if (!templates && !catalog) return <>{props.children}</>;
  const tabs = (props.tabs ?? []).map(tab => ({
    ...tab,
    href: `${
      tab.href.startsWith('/') ? tab.href : `${parentPath}/${tab.href}`
    }?headerProof=${unifiedHeaderMode()}`,
    matchStrategy: 'prefix' as const,
  }));
  const title = templates ? 'Self-Service' : 'Git Repositories';
  return (
    <>
      <ComparedHeader
        title={title}
        bodyTitle={templates ? 'Templates' : 'Git Repositories'}
        description={templates ? templateDescription : repositoryDescription}
        tabs={tabs}
        actions={templates ? <TemplateActions /> : <RepositoryActions />}
      />
      {props.children}
    </>
  );
}

function RepositoryEntityHeader({ tabs }: EntityHeaderLayoutProps) {
  const { pathname } = useLocation();
  const { entity } = useAsyncEntity();
  const presentation = useEntityPresentation(entity!);
  const { isStarredEntity, toggleStarredEntity } = useStarredEntity(entity!);
  const entityBase = `/catalog/${
    entity!.metadata.namespace ?? 'default'
  }/${entity!.kind.toLowerCase()}/${entity!.metadata.name}`;
  const flatTabs = tabs
    .flatMap(tab => ('items' in tab ? tab.items : [tab]))
    .map(tab => ({
      ...tab,
      href: `${entityBase}${
        tab.href ? `/${tab.href}` : ''
      }?headerProof=${unifiedHeaderMode()}`,
      matchStrategy: 'exact' as const,
    }));
  return (
    <ComparedHeader
      title="Git Repositories"
      breadcrumbs={[
        {
          label: 'Git Repositories',
          href: `/catalog?catalogProof=stock&headerProof=${unifiedHeaderMode()}`,
        },
        { label: presentation.primaryTitle, href: pathname },
      ]}
      tabs={flatTabs}
      actions={
        <Flex gap="3" align="center">
          <Button
            variant="secondary"
            aria-label={
              isStarredEntity ? 'Remove from favorites' : 'Add to favorites'
            }
            onPress={() => toggleStarredEntity()}
          >
            {isStarredEntity ? '★' : '☆'}
          </Button>
          <MenuTrigger>
            <Button variant="primary">Actions</Button>
            <Menu>
              <StockEntityActionItems />
            </Menu>
          </MenuTrigger>
        </Flex>
      }
    />
  );
}

export const unifiedPageHeader: ExtensionDefinition =
  SwappableComponentBlueprint.make({
    name: 'core-page-layout',
    params: define =>
      define({ component: PageLayout, loader: () => UnifiedPageLayout }),
  });

/** Supported nested replacement: retains the stock entity route, loading and tabs. */
export const unifiedRepositoryEntityHeader: ExtensionDefinition =
  EntityHeaderLayoutBlueprint.make({
    name: 'repository-header-proof',
    params: {
      filter: entity => entity.spec?.type === 'git-repository',
      loader: async () => RepositoryEntityHeader,
    },
  });
