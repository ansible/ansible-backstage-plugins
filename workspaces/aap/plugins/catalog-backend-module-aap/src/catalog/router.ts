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
import type { SyncOperation, SyncOperations } from './providers/SyncOperations';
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

import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import type { CatalogClient } from '@backstage/catalog-client';
import { ConflictError } from '@backstage/errors';

import type { CatalogStatusSourcesService } from '@ansible/portal-plugin-node';
import type { IUserProvisioner } from '@ansible/aap-node';
import type { JsonObject } from '@backstage/types';

/** Installation profiles owned by the AAP catalog implementation. */
export type AapCatalogSlice = 'aap' | 'all';
import {
  createRequireSuperuserMiddleware,
  createPermissionCheckMiddleware,
} from './helpers';

type ProviderSyncStatus = 'success' | 'failure' | null;

type AapProviderSyncStatusBlock = {
  configured: boolean;
  operations: Record<string, SyncOperation>;
  lastSync: string | null;
  syncInProgress: boolean;
  lastFailedSyncTime: string | null;
  lastSyncStatus: ProviderSyncStatus;
  lastDuplicateEntityCount: number;
  lastMissingOrganizations: string[];
};

type AapSyncStatusPayload = {
  orgsUsersTeams: AapProviderSyncStatusBlock;
  jobTemplates: AapProviderSyncStatusBlock;
};

/** Default status block when a provider is not configured. */
const DEFAULT_AAP_STATUS_BLOCK: AapProviderSyncStatusBlock = {
  configured: false,
  operations: {},
  lastSync: null,
  syncInProgress: false,
  lastFailedSyncTime: null,
  lastSyncStatus: null,
  lastDuplicateEntityCount: 0,
  lastMissingOrganizations: [],
};
/** Owner-local router view; no concrete provider implementation is required. */
export interface AapSyncProvider {
  getSyncOperations(): Pick<SyncOperations, 'reserve' | 'reject' | 'snapshot'>;
  getTaskId(): string | undefined;
  getLastSyncTime(): string | null;
  getIsSyncing(): boolean;
  getLastFailedSyncTime(): string | null;
  getLastSyncStatus(): ProviderSyncStatus;
  getLastDuplicateEntityCount(): number;
  getLastMissingOrganizations(): string[];
}

export interface AapRouterOptions {
  slice: AapCatalogSlice;
  logger: LoggerService;
  config: Config;
  scheduler: SchedulerService;
  aapEntityProvider?: AapSyncProvider;
  jobTemplateProvider?: AapSyncProvider;
  httpAuth: HttpAuthService;
  userInfo: UserInfoService;
  auth: AuthService;
  catalogClient: CatalogClient;
  permissions: PermissionsService;
  statusSources?: CatalogStatusSourcesService;
  /** Opt in to serving the legacy URL; custom hosts choose one route owner. */
  includeLegacyStatusRoute?: boolean;
  allowedExternalAccessSubjects?: string[];
  /** Enables the user provisioning endpoint when provided. */
  userProvisioner?: IUserProvisioner;
}

export function createRouter(
  options: AapRouterOptions,
): Promise<express.Router> {
  const {
    slice,
    logger,
    scheduler,
    aapEntityProvider,
    jobTemplateProvider,
    httpAuth,
    userInfo,
    auth,
    catalogClient,
    permissions,
    statusSources,
    allowedExternalAccessSubjects,
    userProvisioner,
  } = options;
  if (slice !== 'aap' && slice !== 'all') {
    throw new Error('Use the content owner router for content and EE routes.');
  }
  if (slice === 'all' && !statusSources) {
    throw new Error(
      'Combined status requires the SDK catalog status service. Custom callers must pass statusSources or use the AAP-only slice.',
    );
  }
  // eslint-disable-next-line new-cap
  const router = Router();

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

  const createAsyncSyncHandler = (provider: AapSyncProvider, label: string) => {
    return async (req: express.Request, response: express.Response) => {
      const taskId = provider.getTaskId();
      if (!taskId) {
        response.status(500).json({
          status: 'failed',
          error: 'Provider not yet initialized. Retry after startup.',
        });
        return;
      }
      const requestId = req.get('X-Portal-Sync-Request-Id');
      if (
        requestId !== undefined &&
        !/^[a-zA-Z0-9-]{16,128}$/.test(requestId)
      ) {
        response.status(400).json({ error: 'Invalid sync request ID' });
        return;
      }
      const operations = provider.getSyncOperations();
      if (requestId) {
        const receipt = operations.reserve(requestId);
        if (receipt.existing || receipt.running) {
          response.status(200).json({ status: 'already_syncing', requestId });
          return;
        }
      }
      try {
        await scheduler.triggerTask(taskId);
        logger.info(`Triggered ${label} sync via scheduler`);
        response.status(202).json({
          status: 'sync_started',
          ...(requestId ? { requestId } : {}),
        });
      } catch (err) {
        if (err instanceof ConflictError) {
          logger.info(`Skipping ${label} sync: already in progress`);
          response.status(200).json({
            status: 'already_syncing',
            ...(requestId ? { requestId } : {}),
          });
          return;
        }
        if (requestId) {
          const receipt = operations.snapshot()[requestId];
          if (receipt && receipt.state !== 'pending') {
            logger.warn(
              'Sync request joined an execution while its scheduler trigger failed',
            );
            response.status(202).json({ status: 'sync_started', requestId });
            return;
          }
          operations.reject(requestId);
        }
        throw err;
      }
    };
  };

  if (userProvisioner) {
    router.post(
      '/aap/create_user',
      requireSuperuserMiddleware,
      express.json(),
      async (request, response) => {
        const body = request.body as
          | { username?: unknown; userID?: unknown }
          | undefined;
        const username =
          typeof body?.username === 'string' ? body.username.trim() : '';
        const userID = body?.userID;

        if (!username) {
          response.status(400).json({ error: 'username is required' });
          return;
        }
        if (/[\p{Cc}\p{Zl}\p{Zp}]/u.test(username)) {
          response
            .status(400)
            .json({ error: 'username contains invalid characters' });
          return;
        }
        if (typeof userID !== 'number' || !Number.isFinite(userID)) {
          response.status(400).json({ error: 'userID is required' });
          return;
        }

        try {
          const created = await userProvisioner.createUser(username, userID);
          response.status(200).json({ success: true, user: username, created });
        } catch (error) {
          logger.error('AAP user provisioning failed', { error });
          response.status(500).json({ error: 'AAP user provisioning failed' });
        }
      },
    );
  }

  if (aapEntityProvider) {
    router.post(
      '/ansible/sync/from-aap/orgs_users_teams',
      express.json(),
      requireSuperuserMiddleware,
      createAsyncSyncHandler(aapEntityProvider, 'orgs, users and teams'),
    );
  }

  if (jobTemplateProvider) {
    router.post(
      '/ansible/sync/from-aap/job_templates',
      express.json(),
      requireSuperuserMiddleware,
      createAsyncSyncHandler(jobTemplateProvider, 'job templates'),
    );
  }

  const syncStatusPermissionMiddleware = createPermissionCheckMiddleware(
    { httpAuth, permissions },
    [catalogEntityReadPermission],
  );

  const buildAapSyncStatusPayload = (): AapSyncStatusPayload => ({
    orgsUsersTeams: aapEntityProvider
      ? {
          configured: true,
          operations: aapEntityProvider.getSyncOperations().snapshot(),
          lastSync: aapEntityProvider.getLastSyncTime(),
          syncInProgress: aapEntityProvider.getIsSyncing(),
          lastFailedSyncTime: aapEntityProvider.getLastFailedSyncTime(),
          lastSyncStatus: aapEntityProvider.getLastSyncStatus(),
          lastDuplicateEntityCount:
            aapEntityProvider.getLastDuplicateEntityCount(),
          lastMissingOrganizations:
            aapEntityProvider.getLastMissingOrganizations(),
        }
      : DEFAULT_AAP_STATUS_BLOCK,
    jobTemplates: jobTemplateProvider
      ? {
          configured: true,
          operations: jobTemplateProvider.getSyncOperations().snapshot(),
          lastSync: jobTemplateProvider.getLastSyncTime(),
          syncInProgress: jobTemplateProvider.getIsSyncing(),
          lastFailedSyncTime: jobTemplateProvider.getLastFailedSyncTime(),
          lastSyncStatus: jobTemplateProvider.getLastSyncStatus(),
          lastDuplicateEntityCount:
            jobTemplateProvider.getLastDuplicateEntityCount(),
          lastMissingOrganizations:
            jobTemplateProvider.getLastMissingOrganizations(),
        }
      : DEFAULT_AAP_STATUS_BLOCK,
  });

  statusSources?.register({
    id: 'aap.catalog-sync',
    source: {
      isReady: () => true,
      getStatus: () =>
        aapEntityProvider || jobTemplateProvider
          ? buildAapSyncStatusPayload()
          : {},
    },
  });

  if (options.includeLegacyStatusRoute === true) {
    // Registry presence does not prove that all status contributors registered.
    // Module loaders and custom hosts explicitly choose this legacy route owner.
    router.get(
      '/ansible/sync/status',
      createPermissionCheckMiddleware({ httpAuth, permissions }, [
        catalogEntityReadPermission,
      ]),
      (request, response) => {
        const perms = response.locals.permissions as Record<string, boolean>;
        if (!perms[catalogEntityReadPermission.name]) {
          response
            .status(403)
            .json({ error: 'Forbidden: insufficient permissions' });
          return;
        }

        logger.info('Getting sync status');
        const aapEntities = request.query.aap_entities === 'true';
        const ansibleContents = request.query.ansible_contents === 'true';
        const noQueryParams =
          request.query.aap_entities === undefined &&
          request.query.ansible_contents === undefined;

        try {
          const result: { aap?: AapSyncStatusPayload; content?: JsonObject } =
            {};

          // Include aap block if aap_entities=true or no query params
          if (
            (aapEntities || noQueryParams) &&
            (aapEntityProvider || jobTemplateProvider)
          ) {
            result.aap = buildAapSyncStatusPayload();
          }

          if (ansibleContents || noQueryParams) {
            const contentSource =
              slice === 'all'
                ? statusSources!.get('content.catalog-sync')
                : statusSources?.getOptional('content.catalog-sync');
            if (contentSource) result.content = contentSource.getStatus();
          }

          response.status(200).json(result);
        } catch (error) {
          const errorMessage =
            error instanceof Error ? error.message : String(error);
          logger.error(`Failed to get sync status: ${errorMessage}`);

          response.status(500).json({
            error: `Failed to get sync status: ${errorMessage}`,
            aap: {
              orgsUsersTeams: null,
              jobTemplates: null,
            },
            content: null,
          });
        }
      },
    );
  }

  if (aapEntityProvider || jobTemplateProvider) {
    const sendAapStatus: express.RequestHandler = (_request, response) => {
      const perms = response.locals.permissions as Record<string, boolean>;
      if (!perms[catalogEntityReadPermission.name]) {
        response
          .status(403)
          .json({ error: 'Forbidden: insufficient permissions' });
        return;
      }
      response.status(200).json({ aap: buildAapSyncStatusPayload() });
    };

    router.get(
      '/ansible/sync/status/aap',
      syncStatusPermissionMiddleware,
      sendAapStatus,
    );
  }

  return Promise.resolve(router);
}
