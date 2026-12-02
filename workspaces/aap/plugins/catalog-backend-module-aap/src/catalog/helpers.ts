import type { RequestHandler } from 'express';
import {
  sanitizeAapName,
  toSourceNamespace,
  DEFAULT_CATALOG_ENTITY_SOURCE,
  type CatalogEntitySource,
} from '@ansible/aap-common';
import {
  type RequireSuperuserDeps as SharedSuperuserDeps,
  checkRequireSuperuser as checkSharedSuperuser,
  createRequireSuperuserMiddleware as createSharedSuperuser,
} from '@ansible/portal-plugin-node';

export { createPermissionCheckMiddleware } from '@ansible/portal-plugin-node';
export type RequireSuperuserDeps = Omit<
  SharedSuperuserDeps,
  'superuserAnnotation'
>;
export const checkRequireSuperuser = (
  deps: RequireSuperuserDeps,
): ReturnType<typeof checkSharedSuperuser> =>
  checkSharedSuperuser({
    ...deps,
    superuserAnnotation: 'aap.platform/is_superuser',
  });
export const createRequireSuperuserMiddleware = (
  deps: RequireSuperuserDeps,
): RequestHandler =>
  createSharedSuperuser({
    ...deps,
    superuserAnnotation: 'aap.platform/is_superuser',
  });

const BACKSTAGE_NAMESPACE_REGEX = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/;

/**
 * @deprecated Use sanitizeAapName from @ansible/aap-common instead.
 * This function is kept for backward compatibility but delegates to the shared implementation.
 * @see AAP-91915 - Consolidated into single shared sanitizer
 */
export function formatNameSpace(name: string): string {
  return sanitizeAapName(name);
}

export function getEffectiveNamespace(
  orgName: string,
  _allOrgs: string[],
  identity: {
    multiOrgEnabled?: boolean;
    orgId?: number;
    source?: CatalogEntitySource;
  } = {},
): string {
  return toSourceNamespace(
    orgName,
    identity.source ?? DEFAULT_CATALOG_ENTITY_SOURCE,
    identity,
  );
}

export function validateNamespace(namespace: string, orgName: string): void {
  if (!namespace || !BACKSTAGE_NAMESPACE_REGEX.test(namespace)) {
    throw new Error(
      `Organization name "${orgName}" produces invalid Backstage namespace "${namespace}". ` +
        `Namespaces must match ${BACKSTAGE_NAMESPACE_REGEX}.`,
    );
  }
}
