/*
 * Copyright 2025 The Ansible plugin Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import express from 'express';
import Router from 'express-promise-router';
import type { Config } from '@backstage/config';
import type {
  LoggerService,
  HttpAuthService,
  UserInfoService,
  AuthService,
  PermissionsService,
  SchedulerService,
} from '@backstage/backend-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import type { CatalogClient } from '@backstage/catalog-client';
import { ConflictError } from '@backstage/errors';
import {
  ScmClientFactory,
  type CatalogStatusSourcesService,
} from '@ansible/portal-plugin-node';
import {
  gitRepositoriesViewPermission,
  collectionsViewPermission,
  executionEnvironmentsViewPermission,
} from '@ansible/automation-content-common/permissions';
import {
  OCIClient,
  readOciCollectionReadme,
  RegistryError,
} from '@ansible/automation-content-common';
import { readRegistryConfigs } from '@ansible/plugin-catalog-backend-module-automation-content';
import { SCM_INTEGRATION_AUTH_FAILED_CODE } from '@ansible/portal-extension-common';

import type {
  ContentAnsibleGitContentsProvider,
  ContentPahCollectionProvider,
} from './contentProviderContracts';
import {
  SyncFilter,
  parseSourceId,
  findMatchingProviders,
  validateSyncFilter,
  SyncStatus,
  SyncResultStatus,
  SCMSyncResult,
  getSyncResponseStatusCode,
  buildInvalidRepositoryResults,
  resolveProvidersToRun,
  createRequireSuperuserMiddleware,
  createPermissionCheckMiddleware,
  fetchGitHubCIActivityData,
  fetchGitLabCIActivityData,
  isScmIntegrationAuthFailure,
} from './helpers';

type SelfServiceSyncStatus = 'success' | 'failure' | null | 'idle';

export interface ContentRouterOptions {
  slice: 'content' | 'content-contributor' | 'ee';
  logger: LoggerService;
  config: Config;
  scheduler: SchedulerService;
  pahCollectionProviders: ContentPahCollectionProvider[];
  ansibleGitContentsProviders?: ContentAnsibleGitContentsProvider[];
  httpAuth: HttpAuthService;
  userInfo: UserInfoService;
  auth: AuthService;
  catalogClient: CatalogClient;
  permissions: PermissionsService;
  statusSources?: CatalogStatusSourcesService;
  allowedExternalAccessSubjects?: string[];
}

export function getContentSyncStatus(
  options: Pick<
    ContentRouterOptions,
    'pahCollectionProviders' | 'ansibleGitContentsProviders'
  >,
) {
  const { pahCollectionProviders, ansibleGitContentsProviders = [] } = options;

  const pahProviders = pahCollectionProviders.map(provider => ({
    sourceId: provider.getSourceId(),
    repository: provider.getPahRepositoryName(),
    providerName: provider.getProviderName(),
    enabled: provider.isEnabled(),
    syncInProgress: provider.getIsSyncing(),
    lastSyncTime: provider.getLastSyncTime(),
    lastFailedSyncTime: provider.getLastFailedSyncTime(),
    lastSyncStatus: provider.getLastSyncStatus(),
    collectionsFound: provider.getCurrentCollectionsCount(),
    collectionsDelta: provider.getCollectionsDelta(),
  }));
  const scmProviders = ansibleGitContentsProviders.map(provider => {
    const providerInfo = parseSourceId(provider.getSourceId());
    return {
      sourceId: provider.getSourceId(),
      scmProvider: providerInfo.scmProvider,
      hostName: providerInfo.hostName,
      organization: providerInfo.organization,
      providerName: provider.getProviderName(),
      enabled: provider.isEnabled(),
      syncInProgress: provider.getIsSyncing(),
      lastSyncTime: provider.getLastSyncTime(),
      lastFailedSyncTime: provider.getLastFailedSyncTime(),
      lastSyncStatus: provider.getLastSyncStatus(),
      collectionsFound: provider.getCurrentCollectionsCount(),
      collectionsDelta: provider.getCollectionsDelta(),
    };
  });
  const providers = [...pahProviders, ...scmProviders];
  return {
    syncInProgress: providers.some(p => p.syncInProgress),
    providers,
  };
}

export function createRouter(
  options: ContentRouterOptions,
): Promise<express.Router> {
  const {
    slice,
    logger,
    config,
    scheduler,
    pahCollectionProviders,
    ansibleGitContentsProviders = [],
    httpAuth,
    userInfo,
    auth,
    catalogClient,
    permissions,
    allowedExternalAccessSubjects,
    statusSources,
  } = options;
  const includeContent = slice !== 'ee';
  const includeEe = true;
  const buildContentSyncStatusPayload = () => getContentSyncStatus(options);

  // eslint-disable-next-line new-cap
  const router = Router();
  const scmClientFactory = new ScmClientFactory({ rootConfig: config, logger });

  // OCI registry connections for the file-content OCI dispatch. Endpoints and
  // credentials come only from Backstage configuration — the same reader the
  // automation-content module uses at startup, so the route can serve a
  // registry but never learn about one the deployment did not configure.
  const ociRegistryConnections = new Map(
    readRegistryConfigs(config).map(entry => [
      entry.connection.name,
      entry.connection,
    ]),
  );

  // Note: Don't apply express.json() globally to avoid conflicts with catalog backend.
  // Apply it only to specific routes that need JSON body parsing (e.g. POST handlers).

  // 1:1 mapping repository name -> PAHCollectionProvider (built once at router creation)
  const _PAH_PROVIDERS = new Map<string, ContentPahCollectionProvider>();
  for (const provider of pahCollectionProviders) {
    _PAH_PROVIDERS.set(provider.getPahRepositoryName(), provider);
  }

  const _GIT_CONTENTS_PROVIDERS = new Map<
    string,
    ContentAnsibleGitContentsProvider
  >();
  for (const provider of ansibleGitContentsProviders) {
    _GIT_CONTENTS_PROVIDERS.set(provider.getSourceId(), provider);
  }

  const requireSuperuserMiddleware = createRequireSuperuserMiddleware({
    httpAuth,
    userInfo,
    auth,
    catalogClient,
    logger,
    allowedExternalAccessSubjects,
  });

  router.get('/health', (_, response) => {
    logger.info('PONG!');
    response.json({ status: 'ok' });
  });

  const syncStatusPermissionMiddleware = createPermissionCheckMiddleware(
    { httpAuth, permissions },
    [catalogEntityReadPermission],
  );

  if (includeContent) {
    router.get(
      '/ansible/sync/status/content',
      syncStatusPermissionMiddleware,
      (_request, response) => {
        const perms = response.locals.permissions as Record<string, boolean>;
        if (!perms[catalogEntityReadPermission.name]) {
          response
            .status(403)
            .json({ error: 'Forbidden: insufficient permissions' });
          return;
        }
        response.status(200).json({ content: buildContentSyncStatusPayload() });
      },
    );
  }

  // Preserve legacy combined URL for content-only deployments (§4.4 / UI polling).
  if (includeContent && slice === 'content') {
    router.get(
      '/ansible/sync/status',
      syncStatusPermissionMiddleware,
      (request, response) => {
        const perms = response.locals.permissions as Record<string, boolean>;
        if (!perms[catalogEntityReadPermission.name]) {
          response
            .status(403)
            .json({ error: 'Forbidden: insufficient permissions' });
          return;
        }

        const aapEntities = request.query.aap_entities === 'true';
        const aapSource = statusSources?.getOptional('aap.catalog-sync');
        const ansibleContents = request.query.ansible_contents === 'true';
        const noQueryParams =
          request.query.aap_entities === undefined &&
          request.query.ansible_contents === undefined;

        if (!aapSource && !ansibleContents && !noQueryParams) {
          response.status(404).json({ error: 'Not found' });
          return;
        }

        try {
          const result: Record<string, unknown> = {};
          if (aapSource && (aapEntities || noQueryParams)) {
            const aapStatus = aapSource.getStatus();
            if (Object.keys(aapStatus).length) result.aap = aapStatus;
          }
          if (ansibleContents || noQueryParams) {
            result.content = buildContentSyncStatusPayload();
          }
          response.status(200).json(result);
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          logger.error(`Failed to get sync status: ${message}`);
          response.status(500).json({
            error: `Failed to get sync status: ${message}`,
            aap: { orgsUsersTeams: null, jobTemplates: null },
            content: null,
          });
        }
      },
    );
  }

  if (includeEe) {
    router.get(
      '/ansible/sync/status/self-service',
      syncStatusPermissionMiddleware,
      (_request, response) => {
        const perms = response.locals.permissions as Record<string, boolean>;
        if (!perms[catalogEntityReadPermission.name]) {
          response
            .status(403)
            .json({ error: 'Forbidden: insufficient permissions' });
          return;
        }
        response.status(200).json({
          selfService: {
            syncInProgress: false,
            lastSyncStatus: 'idle' satisfies SelfServiceSyncStatus,
          },
        });
      },
    );
  }

  if (includeContent) {
    const getProvidersFromFilters = (
      filters: SyncFilter[],
    ): ContentAnsibleGitContentsProvider[] => {
      const matchedIds = findMatchingProviders(
        ansibleGitContentsProviders,
        filters,
      );
      return Array.from(matchedIds).flatMap(id => {
        const provider = _GIT_CONTENTS_PROVIDERS.get(id);
        return provider === undefined ? [] : [provider];
      });
    };

    router.post(
      '/ansible/sync/from-aap/content',
      express.json(),
      requireSuperuserMiddleware,
      async (request, response) => {
        // Extract repository names from request body
        // Expected format: { "filters": [{ "repository_name": "rh-certified" }, { "repository_name": "validated" }] }
        const { filters } = request.body as {
          filters?: Array<{ repository_name: string }>;
        };

        let repositoryNames: string[];
        if (!filters || filters.length === 0) {
          // if no filters provided, assume all repositories should be synced
          repositoryNames = [];
        } else {
          // extract repository_name from each filter object
          repositoryNames = filters
            .map(f => f.repository_name)
            .filter(
              (name): name is string =>
                typeof name === 'string' && name.length > 0,
            );
        }

        const { providersToRun, invalidRepositories } = resolveProvidersToRun(
          repositoryNames,
          _PAH_PROVIDERS,
          pahCollectionProviders,
        );

        logger.info(
          `Starting PAH collections sync for repository name(s): ${
            providersToRun.length > 0
              ? providersToRun.map(p => p.getPahRepositoryName()).join(', ')
              : 'none'
          }`,
        );

        interface PAHSyncResult {
          repositoryName: string;
          providerName?: string;
          status: SyncResultStatus;
          error?: { code: string; message: string };
        }

        const results: PAHSyncResult[] = await Promise.all(
          providersToRun.map(async provider => {
            const repositoryName = provider.getPahRepositoryName();
            const providerName = provider.getProviderName();
            const taskId = provider.getTaskId();

            if (!taskId) {
              logger.error(
                `Cannot trigger sync for ${repositoryName}: provider not yet initialized`,
              );
              return {
                repositoryName,
                providerName,
                status: 'failed' as SyncResultStatus,
                error: {
                  code: 'SYNC_START_FAILED',
                  message: 'Provider not yet initialized. Retry after startup.',
                },
              };
            }

            try {
              await scheduler.triggerTask(taskId);
            } catch (err) {
              if (err instanceof ConflictError) {
                logger.info(
                  `Skipping sync for ${repositoryName}: sync already in progress`,
                );
                return {
                  repositoryName,
                  providerName,
                  status: 'already_syncing' as SyncResultStatus,
                };
              }
              throw err;
            }
            logger.info(`Triggered sync for ${repositoryName} via scheduler`);
            return {
              repositoryName,
              providerName,
              status: 'sync_started' as SyncResultStatus,
            };
          }),
        );

        results.push(...buildInvalidRepositoryResults(invalidRepositories));

        const summary: SyncStatus & { total: number } = {
          total: results.length,
          sync_started: results.filter(r => r.status === 'sync_started').length,
          already_syncing: results.filter(r => r.status === 'already_syncing')
            .length,
          failed: results.filter(r => r.status === 'failed').length,
          invalid: results.filter(r => r.status === 'invalid').length,
        };

        const emptyRequest =
          repositoryNames.length === 0 && pahCollectionProviders.length === 0;

        const statusCode = getSyncResponseStatusCode({ results, emptyRequest });

        response.status(statusCode).json({
          summary,
          results,
        });
      },
    );

    // sync endpoint using POST with hierarchical filtering
    // filter hierarchy: scmProvider -> hostName -> organization
    //  - scmProvider can come alone (syncs all hosts and orgs for that provider)
    //  - hostName requires scmProvider
    //  - organization requires both scmProvider and hostName
    //
    // request body examples:
    //  {} or { "filters": [] } -> sync all sources
    //  { "filters": [{ "scmProvider": "github" }] } -> all github sources
    //  { "filters": [{ "scmProvider": "github", "hostName": "my-source-1" }] } -> all orgs in my-source-1
    //  { "filters": [{ "scmProvider": "gitlab", "hostName": "my-source-2", "organization": "ansible-team" }] } -> particular org sync
    //  { "filters": [
    //      { "scmProvider": "github", "hostName": "my-source-1", "organization": "ansible-collections" },
    //      { "scmProvider": "gitlab" }
    //    ]
    //  } -> multiple selections
    router.post(
      '/ansible/sync/from-scm/content',
      express.json(),
      requireSuperuserMiddleware,
      async (request, response) => {
        const { filters = [] } = request.body as { filters?: SyncFilter[] };
        const invalidFilters: Array<{ filter: SyncFilter; error: string }> = [];
        for (const filter of filters) {
          const validationError = validateSyncFilter(filter);
          if (validationError) {
            invalidFilters.push({ filter, error: validationError });
          }
        }

        const validFilters = filters.filter(
          f => !invalidFilters.some(inv => inv.filter === f),
        );
        const providersToSync =
          filters.length === 0
            ? ansibleGitContentsProviders
            : getProvidersFromFilters(validFilters);

        logger.info(
          `Starting Ansible Git Contents sync for ${
            providersToSync.length > 0
              ? providersToSync.map(p => p.getSourceId()).join(', ')
              : 'none'
          }`,
        );

        const results: SCMSyncResult[] = await Promise.all(
          providersToSync.map(async provider => {
            const sourceId = provider.getSourceId();
            const providerName = provider.getProviderName();
            const { scmProvider, hostName, organization } =
              parseSourceId(sourceId);
            const taskId = provider.getTaskId();

            if (!taskId) {
              logger.error(
                `Cannot trigger sync for ${sourceId}: provider not yet initialized`,
              );
              return {
                scmProvider,
                hostName,
                organization,
                providerName,
                status: 'failed' as SyncResultStatus,
                error: {
                  code: 'SYNC_START_FAILED',
                  message: 'Provider not yet initialized. Retry after startup.',
                },
              };
            }

            try {
              await scheduler.triggerTask(taskId);
            } catch (err) {
              if (err instanceof ConflictError) {
                logger.info(
                  `Skipping sync for ${sourceId}: sync already in progress`,
                );
                return {
                  scmProvider,
                  hostName,
                  organization,
                  providerName,
                  status: 'already_syncing' as SyncResultStatus,
                };
              }
              throw err;
            }
            logger.info(`Triggered sync for ${sourceId} via scheduler`);
            return {
              scmProvider,
              hostName,
              organization,
              providerName,
              status: 'sync_started' as SyncResultStatus,
            };
          }),
        );

        for (const { filter, error } of invalidFilters) {
          results.push({
            scmProvider: filter.scmProvider || '',
            hostName: filter.hostName || '',
            organization: filter.organization || '',
            status: 'invalid' as SyncResultStatus,
            error: {
              code: 'INVALID_FILTER',
              message: error,
            },
          });
        }

        const summary: SyncStatus & { total: number } = {
          total: results.length,
          sync_started: results.filter(r => r.status === 'sync_started').length,
          already_syncing: results.filter(r => r.status === 'already_syncing')
            .length,
          failed: results.filter(r => r.status === 'failed').length,
          invalid: results.filter(r => r.status === 'invalid').length,
        };

        const emptyRequest =
          filters.length === 0 && ansibleGitContentsProviders.length === 0;
        const statusCode = getSyncResponseStatusCode({ results, emptyRequest });

        response.status(statusCode).json({
          summary,
          results,
        });
      },
    );
  }

  if (includeContent || includeEe) {
    router.get('/ansible/git/file-content', async (request, response) => {
      const credentials = await httpAuth.credentials(request as any);

      const [basicDecisions, [catalogReadDecision]] = await Promise.all([
        permissions.authorize(
          [
            { permission: gitRepositoriesViewPermission },
            { permission: executionEnvironmentsViewPermission },
            { permission: collectionsViewPermission },
          ],
          { credentials },
        ),
        permissions.authorizeConditional(
          [{ permission: catalogEntityReadPermission }],
          { credentials },
        ),
      ]);

      const hasAnyAnsiblePermission = basicDecisions.some(
        d => d.result === AuthorizeResult.ALLOW,
      );
      const hasCatalogRead =
        catalogReadDecision.result !== AuthorizeResult.DENY;

      if (!hasAnyAnsiblePermission || !hasCatalogRead) {
        response
          .status(403)
          .json({ error: 'Forbidden: insufficient permissions' });
        return;
      }

      const { source } = request.query;

      // One route, two sources: Git repositories (the original contract) and
      // OCI collection artifacts (dispatched by ?source=oci). The permission
      // gate above is shared; everything past here is per-source.
      if (source === 'oci') {
        const { registry, repository, digest } = request.query;

        if (
          typeof registry !== 'string' ||
          !registry ||
          typeof repository !== 'string' ||
          !repository ||
          typeof digest !== 'string' ||
          !digest
        ) {
          response.status(400).json({
            error:
              'Missing required query parameters: registry, repository, digest',
          });
          return;
        }

        // Registry endpoints are install-time configuration — the SSRF
        // boundary from the credential guide. The request may only name a
        // configured registry; it can never introduce one.
        const connection = ociRegistryConnections.get(registry);
        if (!connection) {
          response.status(404).json({
            error: `Unknown registry '${registry}'`,
          });
          return;
        }

        try {
          const readme = await readOciCollectionReadme(
            new OCIClient(connection),
            { repository, digest },
          );
          if (!readme) {
            response.status(404).json({
              error: 'README not found for this collection',
            });
            return;
          }
          response.type(readme.mediaType);
          response.send(readme.text);
        } catch (error) {
          const status =
            error instanceof RegistryError && error.status
              ? error.status
              : undefined;
          if (status === 404) {
            response.status(404).json({
              error: 'README not found for this collection',
            });
            return;
          }
          const errorMessage =
            error instanceof Error ? error.message : String(error);
          logger.warn(`Failed to fetch OCI README: ${errorMessage}`);
          response.status(502).json({
            error: `Failed to fetch README from registry: ${errorMessage}`,
          });
        }
        return;
      }

      const { scmProvider, host, owner, repo, filePath, ref } = request.query;

      const required = [
        'scmProvider',
        'host',
        'owner',
        'repo',
        'filePath',
        'ref',
      ];
      const missing = required.filter(p => !request.query[p]);
      if (missing.length > 0) {
        response.status(400).json({
          error: `Missing required query parameters: ${missing.join(', ')}`,
        });
        return;
      }

      const scm = (scmProvider as string).toLowerCase();
      const hostUrl = host as string;
      const ownerName = owner as string;
      const repoName = repo as string;
      const path = filePath as string;
      const refName = ref as string;

      if (!['github', 'gitlab'].includes(scm)) {
        response.status(400).json({
          error: `Unsupported SCM provider '${scm}'. Supported: github, gitlab`,
        });
        return;
      }

      logger.info(
        `Fetching README from ${scm}://${hostUrl}/${ownerName}/${repoName}/${path}@${refName}`,
      );

      try {
        const scmClient = await scmClientFactory.createClient({
          scmProvider: scm as 'github' | 'gitlab',
          host: hostUrl,
          organization: ownerName,
          ...(scm === 'github' ? { repository: repoName } : {}),
        });

        const content = await scmClient.getFileContent(
          {
            name: repoName,
            fullPath: `${ownerName}/${repoName}`,
            defaultBranch: refName,
            url: `https://${hostUrl}/${ownerName}/${repoName}`,
          },
          refName,
          path,
        );

        const ext = path.split('.').pop()?.toLowerCase();
        const contentTypeMap: Record<string, string> = {
          md: 'text/markdown',
          yaml: 'application/yaml',
          yml: 'application/yaml',
          json: 'application/json',
          txt: 'text/plain',
        };
        response.type(contentTypeMap[ext ?? ''] ?? 'text/plain');
        response.send(content);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : String(error);
        logger.warn(`Failed to fetch README: ${errorMessage}`);

        if (errorMessage.toLowerCase().includes('not found')) {
          response.status(404).json({
            error: `Failed to fetch README: ${errorMessage}`,
          });
          return;
        }

        if (isScmIntegrationAuthFailure(errorMessage)) {
          response.status(401).json({
            code: SCM_INTEGRATION_AUTH_FAILED_CODE,
            error:
              'Unable to authenticate with the configured GitHub or GitLab integration.',
          });
          return;
        }

        response.status(500).json({
          error: `Failed to fetch README: ${errorMessage}`,
        });
      }
    });

    // Batch CI activity proxy for GitHub Actions and GitLab Pipelines.
    // POST body: { items: [{ key, provider, owner?, repo?, host?, projectPath?, per_page? }] }
    //   - provider: 'github' | 'gitlab' (required)
    //   - host: SCM hostname (optional, defaults to github.com / gitlab.com)
    //   - per_page: max results per repo (optional, default 15, max 100)
    //   GitHub-specific: owner, repo
    //   GitLab-specific: projectPath
    // Response: { results: { [key]: { status, data } | { error } } }
    router.post(
      '/ansible/git/ci-activity',
      express.json(),
      async (request, response) => {
        const credentials = await httpAuth.credentials(request as any);

        const [[gitRepoDecision], [catalogReadDecision]] = await Promise.all([
          permissions.authorize(
            [{ permission: gitRepositoriesViewPermission }],
            {
              credentials,
            },
          ),
          permissions.authorizeConditional(
            [{ permission: catalogEntityReadPermission }],
            { credentials },
          ),
        ]);

        const hasGitRepoView = gitRepoDecision.result === AuthorizeResult.ALLOW;
        const hasCatalogRead =
          catalogReadDecision.result !== AuthorizeResult.DENY;

        if (!hasGitRepoView || !hasCatalogRead) {
          response
            .status(403)
            .json({ error: 'Forbidden: insufficient permissions' });
          return;
        }

        const { items } = request.body as {
          items?: Array<{
            key: string;
            provider: string;
            owner?: string;
            repo?: string;
            host?: string;
            projectPath?: string;
            per_page?: number;
          }>;
        };

        if (!Array.isArray(items) || items.length === 0) {
          response
            .status(400)
            .json({ error: "'items' must be a non-empty array" });
          return;
        }

        if (items.length > 100) {
          response
            .status(400)
            .json({ error: 'Maximum 100 items per batch request' });
          return;
        }

        const seenKeys = new Set<string>();
        for (const item of items) {
          if (!item.key || typeof item.key !== 'string') {
            response
              .status(400)
              .json({ error: "Each item must have a non-empty 'key'" });
            return;
          }
          if (seenKeys.has(item.key)) {
            response
              .status(400)
              .json({ error: `Duplicate key: '${item.key}'` });
            return;
          }
          seenKeys.add(item.key);
        }

        logger.info(`[ci-activity] Batch request: ${items.length} items`);

        const ciActivityDeps = {
          config,
          logger,
          scmIntegrations: scmClientFactory.integrations,
          githubCredentialsProvider: scmClientFactory.githubCredentialsProvider,
        };

        const CONCURRENCY_LIMIT = 5;
        const results: Record<
          string,
          { status: number; data: unknown } | { error: string }
        > = {};

        const processItem = async (
          item: (typeof items)[number],
        ): Promise<{ status: number; data: unknown } | { error: string }> => {
          const prov = item.provider?.toLowerCase();
          const perPage = Math.min(Number(item.per_page) || 15, 100);

          if (prov === 'github') {
            const result = await fetchGitHubCIActivityData(ciActivityDeps, {
              owner: item.owner ?? '',
              repo: item.repo ?? '',
              host: item.host ?? 'github.com',
              perPage,
            });
            return 'error' in result
              ? { error: result.error }
              : { status: result.status, data: result.data };
          }
          if (prov === 'gitlab') {
            const result = await fetchGitLabCIActivityData(ciActivityDeps, {
              projectPath: item.projectPath ?? '',
              host: item.host ?? 'gitlab.com',
              perPage,
            });
            return 'error' in result
              ? { error: result.error }
              : { status: result.status, data: result.data };
          }
          return { error: `Unknown provider: ${prov}` };
        };

        let index = 0;
        // NOSONAR: await-in-loop is intentional — bounded worker pool pattern.
        // Multiple workers run concurrently via Promise.all below.
        const processNext = async (): Promise<void> => {
          while (index < items.length) {
            const currentIndex = index++;
            const item = items[currentIndex];
            try {
              results[item.key] = await processItem(item); // NOSONAR
            } catch (err) {
              const msg =
                err instanceof Error ? err.message : 'Unknown error occurred';
              logger.warn(`[ci-activity] Item '${item.key}' failed: ${msg}`);
              results[item.key] = { error: msg };
            }
          }
        };

        const workers = Array.from(
          { length: Math.min(CONCURRENCY_LIMIT, items.length) },
          () => processNext(),
        );
        await Promise.all(workers);

        const errorCount = Object.values(results).filter(
          r => 'error' in r,
        ).length;
        if (errorCount > 0) {
          logger.warn(
            `[ci-activity] ${errorCount}/${items.length} items failed`,
          );
        }

        response.status(200).json({ results });
      },
    );
  }

  return Promise.resolve(router);
}
