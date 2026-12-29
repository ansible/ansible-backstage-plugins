import {
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
  Fragment,
} from 'react';
import {
  NativeCatalogHeaderActions,
  useNativeCatalogTabs,
} from '@ansible/portal-extension-host/alpha';
import { portalContributionsApiRef } from '@ansible/portal-extension-api/alpha';
import {
  Page,
  Content,
  HeaderTabs,
  LinkButton,
} from '@backstage/core-components';
import { Box, Button, makeStyles } from '@material-ui/core';
import {
  Navigate,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useSearchParams,
} from 'react-router-dom';
import CategoryOutlinedIcon from '@material-ui/icons/CategoryOutlined';
import TimelineIcon from '@material-ui/icons/Timeline';
import { RequirePermission } from '@backstage/plugin-permission-react';
import { gitRepositoriesViewPermission } from '@ansible/automation-content-common/permissions';
import { fetchCatalogContentSyncStatus } from '@ansible/portal-plugin-sdk';

import {
  useApi,
  useApiHolder,
  discoveryApiRef,
  fetchApiRef,
  useRouteRef,
} from '@backstage/core-plugin-api';
import {
  useExtensionTabs,
  useExtensionActions,
  EXTENSION_POINTS,
  CONTENT_TYPES,
} from '@ansible/portal-extension-api';
import { catalogSyncEvents } from '../common/UnifiedCatalogSync';
import { useSyncStatusPolling } from '../../hooks';
import type { SyncStatusMap } from '../common';
import { ExtensionTabContent } from '../../extensions/ExtensionRenderer';

import { gitRepositoriesRouteRef } from '../../routes';
import { RepositoriesPageHeaderSection } from './RepositoriesPageHeaderSection';
import { RepositoriesTable } from './RepositoriesTable';
import { RepositoriesCIActivityTab } from './RepositoriesCIActivityTab';
import { RepositoryDetailsPage } from './RepositoryDetailsPage';
import { gitReposCache } from './gitReposCache';

type GitRepositoriesPageProps = {
  templatePath?: (namespace: string, name: string) => string;
};

const useStyles = makeStyles(theme => ({
  tabsSection: {
    width: '100%',
    '& .MuiTabs-root': {
      overflow: 'visible',
    },
    '& .MuiTabs-indicator': {
      width: '100vw',
      left: '50% !important',
      marginLeft: '-50vw',
    },
    '& .MuiTab-root': {
      minWidth: 260,
      padding: theme.spacing(2, 5),
      fontSize: 16,
    },
  },
  tabWithIcon: {
    display: 'flex',
    alignItems: 'center',
    gap: 8,
  },
  tabContent: {
    paddingTop: theme.spacing(3),
  },
}));

const tabs = [
  { id: 0, label: 'Catalog', icon: <CategoryOutlinedIcon />, path: 'catalog' },
  { id: 1, label: 'CI Activity', icon: <TimelineIcon />, path: 'ci-activity' },
];

/** Number of hardcoded built-in tabs. Extension tabs occupy indices ≥ this. */
const GIT_REPO_BUILT_IN_TABS = tabs.length;

const getTabIndexFromPath = (
  pathname: string,
  repositoriesPath: string,
): number => {
  if (pathname === `${repositoriesPath}/ci-activity`) return 1;
  return 0;
};

/** Render the filtered repository catalog with host contributions and permission-gated actions. */
export const GitRepositoriesPage = ({
  templatePath,
}: GitRepositoriesPageProps) => {
  const classes = useStyles();
  const location = useLocation();
  const navigate = useNavigate();
  const repositoriesPath = useRouteRef(gitRepositoriesRouteRef)();
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const { isSyncInProgress } = useSyncStatusPolling();

  const [syncStatusMap, setSyncStatusMap] = useState<SyncStatusMap>({});
  const prevSyncInProgressRef = useRef(false);

  const selectedTab = getTabIndexFromPath(location.pathname, repositoriesPath);

  // Extension tabs for the list view. Community plugins register contributions
  // at EXTENSION_POINTS.GIT_REPO_LIST_TABS; they appear after the built-in tabs.
  const legacyExtensionTabs = useExtensionTabs(
    EXTENSION_POINTS.GIT_REPO_LIST_TABS,
    undefined,
    CONTENT_TYPES.PLAYBOOK_REPOSITORY,
  );

  // Extension actions for the list page header (e.g. "Add repository" from APME).
  const listActions = useExtensionActions(
    EXTENSION_POINTS.GIT_REPO_LIST_ACTIONS,
  );
  const nativeContributions = useApiHolder().get(portalContributionsApiRef);
  const [searchParams, setSearchParams] = useSearchParams();
  const catalogContext = useMemo(
    () => ({
      contentType: CONTENT_TYPES.PLAYBOOK_REPOSITORY,
      entityDetailPath: (
        name: string,
        entryPointId?: string,
        filters?: Record<string, string>,
      ) => {
        const params = new URLSearchParams(filters);
        if (entryPointId) params.set('tab', entryPointId);
        const query = params.toString();
        return `${repositoriesPath}/${encodeURIComponent(name)}${
          query ? `?${query}` : ''
        }`;
      },
    }),
    [repositoriesPath],
  );
  const nativeTabs = useNativeCatalogTabs(catalogContext);
  const extensionTabs = nativeTabs ?? legacyExtensionTabs;

  // Tracks which extension tab (0-based into extensionTabs) is active.
  // null = a built-in tab is active (URL-driven); number = extension tab active.
  const [activeExtTabIndex, setActiveExtTabIndex] = useState<number | null>(
    null,
  );

  // Reset extension tab selection whenever the URL-driven built-in tab changes
  // (e.g. browser back/forward, sidebar navigation).
  useEffect(() => {
    if (!nativeContributions) return;
    const id = searchParams.get('catalogTab');
    const index = id ? extensionTabs.findIndex(item => item.id === id) : -1;
    setActiveExtTabIndex(index >= 0 ? index : null);
  }, [location.pathname, searchParams, nativeContributions, extensionTabs]);
  useEffect(() => {
    if (!nativeContributions) setActiveExtTabIndex(null);
  }, [location.pathname, nativeContributions]);

  const fetchSyncStatus = useCallback(async () => {
    try {
      const baseUrl = await discoveryApi.getBaseUrl('catalog');
      const data = await fetchCatalogContentSyncStatus(baseUrl, fetchApi);
      if (!data?.content) return;
      const statusMap: SyncStatusMap = {};
      const providers = data.content.providers || [];
      providers.forEach(provider => {
        statusMap[provider.sourceId] = {
          lastSyncTime: provider.lastSyncTime,
          lastFailedSyncTime: provider.lastFailedSyncTime ?? null,
        };
      });
      setSyncStatusMap(statusMap);
    } catch {
      // Keep the last known sync status when the backend is unavailable.
    }
  }, [discoveryApi, fetchApi]);

  useEffect(() => {
    void fetchSyncStatus();
    const refresh = () => void fetchSyncStatus();
    catalogSyncEvents.addEventListener('settled', refresh);
    return () => catalogSyncEvents.removeEventListener('settled', refresh);
  }, [fetchSyncStatus]);

  useEffect(() => {
    if (prevSyncInProgressRef.current && !isSyncInProgress) {
      void fetchSyncStatus();
    }
    prevSyncInProgressRef.current = isSyncInProgress;
  }, [isSyncInProgress, fetchSyncStatus]);

  const onTabSelect = useCallback(
    (index: number) => {
      if (index < GIT_REPO_BUILT_IN_TABS) {
        // Built-in tab: reset extension selection and navigate to the URL route.
        setActiveExtTabIndex(null);
        const tab = tabs[index];
        if (tab) {
          navigate(`${repositoriesPath}/${tab.path}`);
        }
      } else if (nativeContributions) {
        const id = extensionTabs[index - GIT_REPO_BUILT_IN_TABS]?.id;
        if (id) setSearchParams({ catalogTab: id });
      } else setActiveExtTabIndex(index - GIT_REPO_BUILT_IN_TABS);
    },
    [
      navigate,
      nativeContributions,
      extensionTabs,
      repositoriesPath,
      setSearchParams,
    ],
  );

  let content: React.ReactNode;
  if (activeExtTabIndex !== null) {
    // Extension tab is active — render its component.
    const extContribution = extensionTabs[activeExtTabIndex];
    content = extContribution ? (
      <ExtensionTabContent
        key={extContribution.id}
        contribution={extContribution}
      />
    ) : null;
  } else if (selectedTab === 1) {
    content = (
      <RepositoriesCIActivityTab
        key="ci-activity"
        cachedEntities={gitReposCache.getState()?.entities}
      />
    );
  } else {
    content = <RepositoriesTable key="catalog" syncStatusMap={syncStatusMap} />;
  }

  // Overall tab index for HeaderTabs: extension tabs sit after built-ins.
  const activeTabIndex =
    activeExtTabIndex !== null
      ? GIT_REPO_BUILT_IN_TABS + activeExtTabIndex
      : selectedTab;

  return (
    <Page themeId="app">
      <Content>
        <RepositoriesPageHeaderSection
          actions={
            <>
              {templatePath && (
                <NativeCatalogHeaderActions
                  contentType={CONTENT_TYPES.PLAYBOOK_REPOSITORY}
                  templatePath={templatePath}
                />
              )}
              {!nativeContributions && listActions.length > 0 ? (
                <Fragment>
                  {listActions.map(action =>
                    action.to ? (
                      <LinkButton
                        key={action.id}
                        variant="contained"
                        color="primary"
                        to={action.to}
                        startIcon={action.icon ? <action.icon /> : undefined}
                      >
                        {action.label}
                      </LinkButton>
                    ) : (
                      <Button
                        key={action.id}
                        variant="contained"
                        color="primary"
                        startIcon={action.icon ? <action.icon /> : undefined}
                        disabled
                      >
                        {action.label}
                      </Button>
                    ),
                  )}
                </Fragment>
              ) : undefined}
            </>
          }
        />
        <Box className={classes.tabsSection}>
          <HeaderTabs
            selectedIndex={activeTabIndex}
            onChange={onTabSelect}
            tabs={
              [
                ...tabs.map(({ label, icon }) => ({
                  id: label.toLowerCase().replaceAll(/\s+/g, '-'),
                  label: (
                    <Box className={classes.tabWithIcon}>
                      {icon}
                      {label}
                    </Box>
                  ),
                })),
                ...extensionTabs.map(et => {
                  const Icon = et.icon;
                  return {
                    id: et.id,
                    label: (
                      <Box className={classes.tabWithIcon}>
                        {Icon && <Icon fontSize="small" />}
                        {et.label}
                      </Box>
                    ),
                  };
                }),
              ] as any
            }
          />
        </Box>
        <Box className={classes.tabContent}>{content}</Box>
      </Content>
    </Page>
  );
};

const GitRepositoriesRoutesContent = ({
  templatePath,
}: GitRepositoriesPageProps) => {
  return (
    <Routes>
      <Route index element={<Navigate to="catalog" replace />} />
      <Route
        path="catalog"
        element={<GitRepositoriesPage templatePath={templatePath} />}
      />
      <Route
        path="ci-activity"
        element={<GitRepositoriesPage templatePath={templatePath} />}
      />
      <Route path=":repositoryName" element={<RepositoryDetailsPage />} />
      <Route path="*" element={<Navigate to="catalog" replace />} />
    </Routes>
  );
};

// Standalone route wrapper whose nested routes resolve relative to the
// host-configured repository page mount path.
export const GitRepositoriesRoutesPage = ({
  templatePath,
}: GitRepositoriesPageProps) => {
  return (
    <RequirePermission permission={gitRepositoriesViewPermission}>
      <GitRepositoriesRoutesContent templatePath={templatePath} />
    </RequirePermission>
  );
};
