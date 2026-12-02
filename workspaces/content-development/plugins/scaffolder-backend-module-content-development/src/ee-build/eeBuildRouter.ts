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
  AuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import type { CatalogClient } from '@backstage/catalog-client';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import { createPermission } from '@backstage/plugin-permission-common';
import { createPermissionCheckMiddleware } from '@ansible/portal-plugin-node';
import {
  createRequireUserOrExternalAccessMiddleware,
  parseEeBuildRequestBody,
  resolveEntityAndRepo,
  handleEeBuildDispatch,
  isKnownEeBuildError,
} from './helpers';

// Request the existing browsing grant; Content Management registers its policy.
const executionEnvironmentsViewPermission = createPermission({
  name: 'ansible.execution-environments.view',
  attributes: {},
});

export interface EeBuildRouterOptions {
  logger: LoggerService;
  config: Config;
  httpAuth: HttpAuthService;
  auth: AuthService;
  permissions: PermissionsService;
  catalogClient: CatalogClient;
  allowedExternalAccessSubjects?: string[];
}

/** Existing EE build endpoint, mounted under the catalog plugin for URL compatibility. */
export function createEeBuildRouter(
  options: EeBuildRouterOptions,
): express.Router {
  const {
    logger,
    config,
    httpAuth,
    auth,
    permissions,
    catalogClient,
    allowedExternalAccessSubjects,
  } = options;
  // eslint-disable-next-line new-cap
  const router = Router();
  const requireUserOrExternalAccessForEeBuild =
    createRequireUserOrExternalAccessMiddleware({
      httpAuth,
      auth,
      logger,
      allowedExternalAccessSubjects,
    });

  /**
   * Triggers an EE build via GitHub Actions workflow_dispatch or GitLab CI pipeline.
   * Authenticated Backstage user or allowlisted external-access (service) token; loads the EE entity
   * with that principal's catalog token so RBAC applies.
   */
  router.post(
    '/ansible/ee/build',
    express.json(),
    requireUserOrExternalAccessForEeBuild,
    createPermissionCheckMiddleware({ httpAuth, permissions }, [
      executionEnvironmentsViewPermission,
      catalogEntityReadPermission,
    ]),
    async (request, response) => {
      const perms = response.locals.permissions as Record<string, boolean>;
      if (!Object.values(perms).every(Boolean)) {
        response
          .status(403)
          .json({ error: 'Forbidden: insufficient permissions' });
        return;
      }

      let parsedBody;
      try {
        parsedBody = parseEeBuildRequestBody(request.body);
      } catch (e) {
        response.status(400).json({
          error: e instanceof Error ? e.message : String(e),
        });
        return;
      }

      const resolved = await resolveEntityAndRepo(
        response,
        auth,
        catalogClient,
        parsedBody.entityRef,
      );
      if (!resolved) return;

      try {
        await handleEeBuildDispatch({
          request,
          response,
          logger,
          config,
          resolved,
          parsedBody,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        if (isKnownEeBuildError(msg)) {
          logger.debug(`[ansible/ee/build] Bad request: ${msg}`);
          response.status(400).json({ error: msg });
          return;
        }
        logger.error(`[ansible/ee/build] ${msg}`);
        response
          .status(500)
          .json({ error: 'Internal error during EE build dispatch' });
      }
    },
  );

  return router;
}
