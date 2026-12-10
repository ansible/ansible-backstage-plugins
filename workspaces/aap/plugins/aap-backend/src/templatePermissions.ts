import {
  AAP_BACKEND_PLUGIN_ID,
  AAP_TEMPLATE_ACCESS_PATH,
} from '@ansible/aap-common/constants';
import {
  coreServices,
  createServiceFactory,
  type BackstageCredentials,
  type PermissionsService,
} from '@backstage/backend-plugin-api';
import { CatalogClient } from '@backstage/catalog-client';
import {
  catalogConditions,
  createCatalogConditionalDecision,
} from '@backstage/plugin-catalog-backend/alpha';
import { catalogEntityReadPermission } from '@backstage/plugin-catalog-common/alpha';
import {
  AuthorizeResult,
  isPermission,
  type PermissionCriteria,
  type PermissionCondition,
} from '@backstage/plugin-permission-common';
import { ServerPermissionClient } from '@backstage/plugin-permission-node';
import { templatesViewPermission } from '@ansible/aap-common/permissions';
import {
  AAP_JOB_TEMPLATE_ID_RULE,
  templatePermissionsMarker,
  isAapJobTemplateId,
} from '@ansible/aap-node';

type CatalogConditions = PermissionCriteria<
  PermissionCondition<'catalog-entity'>
>;

export function createTemplatePermissions({
  delegate,
  isUser,
  loadTemplateIds,
  readVisibleEntityRefs,
}: {
  delegate: PermissionsService;
  isUser: (credentials: BackstageCredentials) => boolean;
  loadTemplateIds: (credentials: BackstageCredentials) => Promise<number[]>;
  readVisibleEntityRefs: (
    refs: string[],
    credentials: BackstageCredentials,
  ) => Promise<Set<string>>;
}): PermissionsService & Record<typeof templatePermissionsMarker, true> {
  const otherKinds = {
    not: catalogConditions.isEntityKind({ kinds: ['Template'] }),
  };
  const gitTemplates = {
    not: catalogConditions.hasMetadata({ key: 'aapJobTemplateId' }),
  };

  async function getConditions(
    options: Parameters<PermissionsService['authorize']>[1],
  ): Promise<CatalogConditions> {
    const [view] = await delegate.authorize(
      [{ permission: templatesViewPermission }],
      options,
    );
    // This AAP permission and Controller failures only remove AAP templates.
    // Other templates remain governed by Catalog and Scaffolder permissions.
    const ids =
      view?.result === AuthorizeResult.ALLOW
        ? await loadTemplateIds(options.credentials).catch(() => [])
        : [];
    const allowed: [CatalogConditions, ...CatalogConditions[]] = [
      otherKinds,
      gitTemplates,
    ];
    if (ids.length > 0) {
      allowed.push({
        rule: AAP_JOB_TEMPLATE_ID_RULE,
        resourceType: 'catalog-entity',
        params: { ids },
      });
    }
    return { anyOf: allowed };
  }

  return {
    [templatePermissionsMarker]: true,
    async authorizeConditional(requests, options) {
      const decisions = await delegate.authorizeConditional(requests, options);
      if (
        !isUser(options.credentials) ||
        !requests.some(
          ({ permission }, index) =>
            isPermission(permission, catalogEntityReadPermission) &&
            decisions[index]?.result !== AuthorizeResult.DENY,
        )
      )
        return decisions;

      const conditions = await getConditions(options);
      return decisions.map((decision, index) => {
        if (
          !isPermission(
            requests[index].permission,
            catalogEntityReadPermission,
          ) ||
          decision.result === AuthorizeResult.DENY
        )
          return decision;
        if (decision.result === AuthorizeResult.CONDITIONAL) {
          return {
            ...decision,
            conditions: { allOf: [decision.conditions, conditions] },
          };
        }
        return createCatalogConditionalDecision(
          catalogEntityReadPermission,
          conditions,
        );
      });
    },
    async authorize(requests, options) {
      const decisions = await delegate.authorize(requests, options);
      if (!isUser(options.credentials)) return decisions;

      const checkedRefs = requests.map(({ permission, resourceRef }, index) =>
        decisions[index]?.result === AuthorizeResult.ALLOW &&
        isPermission(permission, catalogEntityReadPermission)
          ? resourceRef
          : undefined,
      );
      const refs = [
        ...new Set(checkedRefs.filter((ref): ref is string => Boolean(ref))),
      ];
      if (refs.length === 0) return decisions;

      // This covers Catalog ancestry and native Search results, which ask for
      // definitive decisions. Catalog's batch endpoint applies the same filter as the list.
      const visible = await readVisibleEntityRefs(refs, options.credentials);
      return decisions.map((decision, index) => {
        const ref = checkedRefs[index];
        return ref && !visible.has(ref)
          ? { result: AuthorizeResult.DENY }
          : decision;
      });
    },
  };
}

export const templatePermissionsServiceFactory = createServiceFactory({
  service: coreServices.permissions,
  deps: {
    auth: coreServices.auth,
    config: coreServices.rootConfig,
    discovery: coreServices.discovery,
    logger: coreServices.logger,
    pluginMetadata: coreServices.pluginMetadata,
  },
  factory({ auth, config, discovery, logger, pluginMetadata }) {
    const delegate = ServerPermissionClient.fromConfig(config, {
      auth,
      discovery,
    });
    if (!['catalog', 'search'].includes(pluginMetadata.getId()))
      return delegate;

    const catalog = new CatalogClient({ discoveryApi: discovery });
    return createTemplatePermissions({
      delegate,
      isUser: credentials => auth.isPrincipal(credentials, 'user'),
      async loadTemplateIds(credentials) {
        try {
          const baseUrl = await discovery.getBaseUrl(AAP_BACKEND_PLUGIN_ID);
          const { token } = await auth.getPluginRequestToken({
            targetPluginId: AAP_BACKEND_PLUGIN_ID,
            onBehalfOf: credentials,
          });
          const response = await fetch(
            `${baseUrl}${AAP_TEMPLATE_ACCESS_PATH}`,
            {
              headers: { Authorization: `Bearer ${token}` },
              signal: AbortSignal.timeout(5_000),
            },
          );
          if (!response.ok)
            throw new Error(
              `AAP template access endpoint returned ${response.status}`,
            );
          const { ids } = await response.json();
          if (!Array.isArray(ids) || !ids.every(isAapJobTemplateId))
            throw new Error('Invalid template access response');
          return ids;
        } catch {
          logger.warn(
            'Unable to resolve the user’s Controller template access',
          );
          return [];
        }
      },
      async readVisibleEntityRefs(refs, credentials) {
        const { token } = await auth.getPluginRequestToken({
          targetPluginId: 'catalog',
          onBehalfOf: credentials,
        });
        const { items } = await catalog.getEntitiesByRefs(
          { entityRefs: refs },
          { token },
        );
        return new Set(refs.filter((_, index) => Boolean(items[index])));
      },
    });
  },
});
