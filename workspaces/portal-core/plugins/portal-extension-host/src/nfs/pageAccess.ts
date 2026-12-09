import type { PermissionRequirement } from '@ansible/portal-extension-common';
import type { ApiHolder } from '@backstage/core-plugin-api';
import { configApiRef } from '@backstage/core-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { hasValidPermission } from './profileMenuTargets';
import type { PageAccessDescriptor } from '@ansible/portal-extension-api/alpha';

function validPermission(requirement: PermissionRequirement): boolean {
  try {
    return hasValidPermission({
      requiredPermission: requirement,
    });
  } catch {
    return false;
  }
}

/** Reject ambiguous policies instead of accidentally treating their page as public. */
export function collectPageAccess(rules: readonly PageAccessDescriptor[]) {
  const pages = new Set<string>();
  for (const rule of rules) {
    if (
      typeof rule?.page !== 'string' ||
      !/^page:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)?$/i.test(rule.page) ||
      pages.has(rule.page)
    ) {
      throw new Error(`Invalid or duplicate page access policy: ${rule?.page}`);
    }
    if (
      !rule.authorization ||
      (rule.authorization.type === 'custom'
        ? typeof rule.authorization.check !== 'function'
        : rule.authorization.type !== 'permission' ||
          !validPermission(rule.authorization.requirement))
    )
      throw new Error(`Invalid authorization for ${rule.page}`);
    pages.add(rule.page);
  }
  return [...rules];
}

export async function checkPageAccess(
  rule: PageAccessDescriptor,
  apis: ApiHolder,
) {
  collectPageAccess([rule]);
  if (rule.authorization.type === 'custom') {
    return (await rule.authorization.check({ apis })) === true;
  }
  if (
    apis.get(configApiRef)?.getOptionalBoolean('permission.enabled') === false
  )
    return true;
  const requirement = rule.authorization.requirement;
  const api = apis.get(permissionApiRef);
  if (!api) throw new Error('Page access requires the permission API');
  const decision = await api.authorize(
    'permission' in requirement ? requirement : { permission: requirement },
  );
  return decision.result === AuthorizeResult.ALLOW;
}
