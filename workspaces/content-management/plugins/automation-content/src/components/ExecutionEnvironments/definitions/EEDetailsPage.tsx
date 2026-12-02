import {
  useNativeEntityPage,
  NativeEntityActionMenu,
} from '@ansible/portal-extension-host/alpha';
import {
  ExtensionTabContent,
  ExtensionCardContent,
} from '@ansible/portal-extension-host';
import { stringifyEntityRef, type Entity } from '@backstage/catalog-model';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import { catalogApiRef } from '@backstage/plugin-catalog-react';
import { Box, Button, Menu, Tab, Tabs } from '@material-ui/core';
import ArrowDropDownIcon from '@material-ui/icons/ArrowDropDown';
import { makeStyles } from '@material-ui/core/styles';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { parseEEDefinition } from '../../../utils/eeDefinitionUtils';
import {
  fetchGitFileContentFromBackend,
  ScmIntegrationAuthError,
  type FetchGitFileOutcome,
} from '../../common';
import { AboutCard } from './AboutCard';
import { BreadcrumbsNavigation } from './BreadcrumbsNavigation';
import { DefinedContentCard } from './DefinedContentCard';
import { EntityNotFound } from './EntityNotFound';
import { Header } from './Header';
import {
  downloadEntityAsTarArchive,
  isEntityBuildable,
  savedEeBuildPath,
} from './helpers';
import { LinksCard } from './LinksCard';
import { ReadmeCard } from './ReadmeCard';
import { ResourcesCard } from './ResourcesCard';
import {
  useExtensionTabs,
  useExtensionCards,
  useExtensionActions,
  EXTENSION_POINTS,
  CONTENT_TYPES,
} from '@ansible/portal-extension-api';
import { ExtensionActionMenuItem } from '../../../extensions/ExtensionRenderer';

const usePageStyles = makeStyles(theme => ({
  root: {
    padding: theme.spacing(3),
    [theme.breakpoints.down('sm')]: {
      padding: theme.spacing(2),
    },
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: theme.spacing(2),
  },
  overviewGrid: {
    display: 'flex',
    gap: theme.spacing(3),
    flexDirection: 'row',
    [theme.breakpoints.down('md')]: {
      flexDirection: 'column',
    },
  },
  sidebar: {
    flex: 1,
    maxWidth: 320,
    display: 'flex',
    flexDirection: 'column',
    gap: theme.spacing(3),
    [theme.breakpoints.down('md')]: {
      maxWidth: '100%',
    },
  },
  readmeWrapper: {
    flex: 1,
    minWidth: 0,
  },
}));

/** Merge parallel readme + EE definition fetch outcomes; auth error if either is integration_auth. */
function applyParallelGitFileOutcomes(
  readmeOutcome: FetchGitFileOutcome | null,
  defOutcome: FetchGitFileOutcome | null,
  setters: {
    setDefaultReadme: (v: string) => void;
    setFetchedDefinition: (v: string | null) => void;
    setScmIntegrationAuthError: (v: boolean) => void;
  },
): void {
  let integrationAuth = false;

  if (readmeOutcome !== null) {
    if (readmeOutcome.ok) {
      setters.setDefaultReadme(readmeOutcome.data);
    } else {
      setters.setDefaultReadme('');
      if (readmeOutcome.reason === 'integration_auth') {
        integrationAuth = true;
      }
    }
  }

  if (defOutcome !== null) {
    if (defOutcome.ok) {
      setters.setFetchedDefinition(defOutcome.data);
    } else {
      setters.setFetchedDefinition(null);
      if (defOutcome.reason === 'integration_auth') {
        integrationAuth = true;
      }
    }
  }

  setters.setScmIntegrationAuthError(integrationAuth);
}

export const EEDetailsPage: React.FC = () => {
  const pageClasses = usePageStyles();
  const { namespace, templateName } = useParams<{
    namespace?: string;
    templateName: string;
  }>();
  const navigate = useNavigate();
  const [tab, setTab] = useState(0);
  const catalogApi = useApi(catalogApiRef);
  const EE_BUILT_IN_TABS = 1; // Overview
  const [entity, setEntity] = useState<Entity | null | undefined>(undefined);
  const selectNativeTab = useCallback(
    (index: number) => setTab(EE_BUILT_IN_TABS + index),
    [],
  );
  const native = useNativeEntityPage(
    entity,
    CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
    selectNativeTab,
  );
  const legacyExtensionTabs = useExtensionTabs(
    EXTENSION_POINTS.EE_DETAIL_TABS,
    entity ?? undefined,
    CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
  );
  const legacyExtensionCards = useExtensionCards(
    EXTENSION_POINTS.EE_DETAIL_CARDS,
    entity ?? undefined,
    CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
  );
  const legacyExtensionActions = useExtensionActions(
    EXTENSION_POINTS.EE_DETAIL_ACTIONS,
    entity ?? undefined,
    CONTENT_TYPES.EXECUTION_ENVIRONMENT_DEFINITION,
  );
  const extensionTabs = native?.tabs ?? legacyExtensionTabs;
  const extensionCards = native?.cards ?? legacyExtensionCards;
  const extensionActions = native ? [] : legacyExtensionActions;
  const [actionsAnchorEl, setActionsAnchorEl] = useState<null | HTMLElement>(
    null,
  );
  const [defaultReadme, setDefaultReadme] = useState<string>('');
  const [fetchedDefinition, setFetchedDefinition] = useState<string | null>(
    null,
  );
  const discoveryApi = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [ownerName, setOwnerName] = useState<string | null>(null);
  const [scmIntegrationAuthError, setScmIntegrationAuthError] = useState(false);

  const getOwnerName = useCallback(async () => {
    const owner = entity?.spec?.owner;
    if (!owner || typeof owner !== 'string') return 'Unknown';
    try {
      const ownerEntity = await catalogApi.getEntityByRef(owner);
      return (
        ownerEntity?.metadata?.title ?? ownerEntity?.metadata?.name ?? owner
      );
    } catch {
      return owner;
    }
  }, [entity, catalogApi]);

  useEffect(() => {
    void getOwnerName().then(name => setOwnerName(name));
  }, [getOwnerName]);

  const callApi = useCallback(() => {
    if (namespace) {
      return catalogApi
        .getEntityByRef(
          stringifyEntityRef({
            kind: 'Component',
            namespace,
            name: templateName ?? '',
          }),
        )
        .then(found =>
          setEntity(
            found?.spec?.type === 'execution-environment' ? found : null,
          ),
        )
        .catch(() => setEntity(null));
    }
    return catalogApi
      .getEntities({
        filter: [
          {
            'metadata.name': templateName ?? '',
            kind: 'Component',
            'spec.type': 'execution-environment',
          },
        ],
      })
      .then(entities => {
        const items = Array.isArray(entities)
          ? entities
          : entities?.items || [];
        const first = items && items.length > 0 ? items[0] : null;
        setEntity(first);
      })
      .catch(() => {
        setEntity(null);
      });
  }, [catalogApi, namespace, templateName]);

  useEffect(() => {
    void callApi();
  }, [callApi]);

  useEffect(() => {
    setScmIntegrationAuthError(false);
  }, [templateName]);

  const parseSourceLocationParams = useCallback((): {
    scmProvider: string;
    host: string;
    owner: string;
    repo: string;
    subdir: string;
    filePath: string;
    ref: string;
  } | null => {
    const sourceLocation =
      entity?.metadata?.annotations?.['backstage.io/source-location'];
    const scm = entity?.metadata?.annotations?.['ansible.io/scm-provider'];
    if (!sourceLocation || !scm) return null;

    const cleanUrl = sourceLocation.replace(/^url:/, '').replace(/\/$/, '');
    let url: URL;
    try {
      url = new URL(cleanUrl);
    } catch {
      return null;
    }

    const host = url.host;
    const parts = url.pathname.split('/').filter(Boolean);
    if (parts.length < 2) return null;

    const owner = parts[0];
    const repo = parts[1];
    const entityScmProvider = scm.toLowerCase();

    let subdir = '';
    let ref = 'main';

    if (scm?.toLowerCase().includes('github')) {
      const treeIndex = parts.indexOf('tree');
      if (treeIndex !== -1 && parts.length > treeIndex + 1) {
        ref = parts[treeIndex + 1];
        subdir = parts.slice(treeIndex + 2).join('/');
      } else {
        subdir = parts.slice(2).join('/');
      }
    } else if (scm?.toLowerCase().includes('gitlab')) {
      const treeIndex = parts.indexOf('tree');
      if (treeIndex !== -1 && parts.length > treeIndex + 1) {
        ref = parts[treeIndex + 1];
        subdir = parts.slice(treeIndex + 2).join('/');
      } else {
        subdir = parts.at(-1) ?? '';
      }
    }

    const filePath = subdir ? `${subdir}/README.md` : 'README.md';

    return {
      scmProvider: entityScmProvider,
      host,
      owner,
      repo,
      subdir,
      filePath,
      ref,
    };
  }, [entity]);

  /** Single effect so parallel readme + definition fetches cannot clobber scmIntegrationAuthError. */
  useEffect(() => {
    let cancelled = false;

    const catchAsOther = (): FetchGitFileOutcome => ({
      ok: false,
      reason: 'other',
    });

    const run = async () => {
      const params = parseSourceLocationParams();
      if (!params) return;

      const needReadme = !entity?.spec?.readme;
      const needDefinition = !!entity && !entity?.spec?.definition;
      if (!needReadme && !needDefinition) return;

      const readmePromise: Promise<FetchGitFileOutcome | null> = needReadme
        ? fetchGitFileContentFromBackend(discoveryApi, fetchApi, {
            scmProvider: params.scmProvider,
            scmHost: params.host,
            scmOrg: params.owner,
            scmRepo: params.repo,
            filePath: params.filePath,
            gitRef: params.ref,
          }).catch(catchAsOther)
        : Promise.resolve(null);

      const definitionFilePath = params.subdir
        ? `${params.subdir}/${
            entity?.metadata?.name ?? 'execution-environment'
          }.yml`
        : `${entity?.metadata?.name ?? 'execution-environment'}.yml`;

      const defPromise: Promise<FetchGitFileOutcome | null> = needDefinition
        ? fetchGitFileContentFromBackend(discoveryApi, fetchApi, {
            scmProvider: params.scmProvider,
            scmHost: params.host,
            scmOrg: params.owner,
            scmRepo: params.repo,
            filePath: definitionFilePath,
            gitRef: params.ref,
          }).catch(catchAsOther)
        : Promise.resolve(null);

      const [readmeOutcome, defOutcome] = await Promise.all([
        readmePromise,
        defPromise,
      ]);

      if (cancelled) return;

      applyParallelGitFileOutcomes(readmeOutcome, defOutcome, {
        setDefaultReadme,
        setFetchedDefinition,
        setScmIntegrationAuthError,
      });
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [entity, discoveryApi, parseSourceLocationParams, fetchApi]);

  useEffect(() => {
    if (entity?.spec?.definition) setFetchedDefinition(null);
  }, [entity?.spec?.definition]);

  /** URL to edit the EE definition file (e.g. test-2.yml), not catalog-info.yaml */
  const parsedDefinition = useMemo(() => {
    const rawDef = entity?.spec?.definition;
    const fromSpec = parseEEDefinition(
      typeof rawDef === 'string' ? rawDef : undefined,
    );
    if (fromSpec) return fromSpec;
    return fetchedDefinition ? parseEEDefinition(fetchedDefinition) : null;
  }, [entity?.spec?.definition, fetchedDefinition]);

  const sourceLocationDisplayUrl = entity?.metadata?.annotations?.[
    'backstage.io/source-location'
  ]
    ? (
        entity.metadata.annotations['backstage.io/source-location'] as string
      ).replace(/^url:/, '')
    : null;

  const handleDownloadArchive = () => {
    if (entity) downloadEntityAsTarArchive(entity);
  };

  const handleRefresh = () => {
    setIsRefreshing(true);
    setDefaultReadme('');
    setFetchedDefinition(null);
    void callApi().finally(() => {
      setIsRefreshing(false);
    });
  };

  const handleNavigateToCatalog = () => {
    navigate('/content/ee/definitions');
  };

  const isDownloadExperience =
    entity?.metadata?.annotations?.['ansible.io/download-experience']
      ?.toString()
      .toLowerCase()
      .trim() === 'true';

  return (
    <Box className={pageClasses.root}>
      {/* Breadcrumb */}
      <BreadcrumbsNavigation
        templateName={templateName || ''}
        onNavigateToCatalog={handleNavigateToCatalog}
      />

      {scmIntegrationAuthError && entity ? (
        <ScmIntegrationAuthError resourceLabel="execution environment" />
      ) : (
        <>
          {/* Header */}
          <Box className={pageClasses.header}>
            <Header
              templateName={templateName?.toString() || ''}
              entity={entity || undefined}
            />
            <Box display="flex" alignItems="center" gridGap={8}>
              {entity && isEntityBuildable(entity) && (
                <Button
                  variant="contained"
                  color="primary"
                  component={Link}
                  to={savedEeBuildPath(
                    entity.metadata.name,
                    entity.metadata.namespace ?? 'default',
                  )}
                >
                  Build
                </Button>
              )}
              {native && <NativeEntityActionMenu contributions={native} />}
              {extensionActions.length > 0 && entity && (
                <>
                  <Button
                    variant="outlined"
                    color="primary"
                    endIcon={<ArrowDropDownIcon />}
                    onClick={event => setActionsAnchorEl(event.currentTarget)}
                  >
                    Actions
                  </Button>
                  <Menu
                    anchorEl={actionsAnchorEl}
                    open={Boolean(actionsAnchorEl)}
                    onClose={() => setActionsAnchorEl(null)}
                  >
                    {extensionActions.map(ea => (
                      <ExtensionActionMenuItem
                        key={ea.id}
                        contribution={ea}
                        entity={entity}
                        onMenuClose={() => setActionsAnchorEl(null)}
                      />
                    ))}
                  </Menu>
                </>
              )}
            </Box>
          </Box>
          <>
            {' '}
            {entity ? (
              <>
                {/* Tabs */}
                <Tabs
                  value={tab}
                  onChange={(_, v) => setTab(v)}
                  style={{ marginTop: 16, marginBottom: 24 }}
                >
                  <Tab label="Overview" />
                  {extensionTabs.map(et => {
                    const Icon = et.icon;
                    return (
                      <Tab
                        key={et.id}
                        label={et.label}
                        icon={Icon ? <Icon fontSize="small" /> : undefined}
                      />
                    );
                  })}
                </Tabs>

                {/* Overview */}
                {tab === 0 && (
                  <Box className={pageClasses.overviewGrid}>
                    {/* Left Column - README (stacks first on narrow) */}
                    <Box className={pageClasses.readmeWrapper}>
                      <ReadmeCard
                        readmeContent={
                          typeof entity?.spec?.readme === 'string' &&
                          entity.spec.readme.trim().length > 0
                            ? entity.spec.readme
                            : defaultReadme
                        }
                      />
                      {extensionCards
                        .filter(c => c.slot === 'overview-left')
                        .map(c => (
                          <ExtensionCardContent
                            key={c.id}
                            contribution={c}
                            entity={entity as Entity}
                          />
                        ))}
                    </Box>

                    {/* Right Column - About, Defined Content, Resources */}
                    <Box className={pageClasses.sidebar}>
                      {/* Links Card */}
                      {isDownloadExperience && (
                        <LinksCard onDownloadArchive={handleDownloadArchive} />
                      )}

                      {/* About Card */}
                      <AboutCard
                        entity={entity}
                        ownerName={ownerName}
                        baseImageName={parsedDefinition?.baseImageName ?? null}
                        sourceLocationUrl={sourceLocationDisplayUrl}
                        isRefreshing={isRefreshing}
                        isDownloadExperience={isDownloadExperience}
                        onRefresh={handleRefresh}
                      />

                      {/* Defined Content Card */}
                      <DefinedContentCard parsedDefinition={parsedDefinition} />

                      <ResourcesCard />

                      {extensionCards
                        .filter(c => c.slot !== 'overview-left')
                        .map(c => (
                          <ExtensionCardContent
                            key={c.id}
                            contribution={c}
                            entity={entity as Entity}
                          />
                        ))}
                    </Box>
                  </Box>
                )}

                {extensionTabs.map((et, i) =>
                  tab === EE_BUILT_IN_TABS + i ? (
                    <ExtensionTabContent
                      key={et.id}
                      contribution={et}
                      entity={entity as Entity}
                    />
                  ) : null,
                )}
              </>
            ) : (
              <> {entity !== undefined && <EntityNotFound />}</>
            )}
          </>
        </>
      )}
    </Box>
  );
};
