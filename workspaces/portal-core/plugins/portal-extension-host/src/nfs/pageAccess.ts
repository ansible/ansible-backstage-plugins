import type { PermissionRequirement } from '@ansible/portal-extension-common';
import type { ApiHolder } from '@backstage/core-plugin-api';
import { configApiRef } from '@backstage/core-plugin-api';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { permissionApiRef } from '@backstage/plugin-permission-react';
import { hasValidPermission } from './profileMenuTargets';
import type {
  PortalContributionsApi,
  PageAccessDescriptor,
} from '@ansible/portal-extension-api/alpha';

function isPageId(page: unknown): page is string {
  return (
    typeof page === 'string' &&
    /^page:[a-z0-9_.-]+(?:\/[a-z0-9_.-]+)?$/i.test(page)
  );
}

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
    if (!isPageId(rule?.page) || pages.has(rule.page)) {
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

/** Isolate invalid declarations without making their pages public or failing app startup. */
export function resolvePageAccess(rules: readonly PageAccessDescriptor[]) {
  const errors: NonNullable<
    PortalContributionsApi['pageAccessErrors']
  >[number][] = [];
  const groups = new Map<string, PageAccessDescriptor[]>();
  const valid: PageAccessDescriptor[] = [];
  const denied = new Set<string>();
  for (const rule of rules) {
    const page = isPageId(rule?.page) ? rule.page : undefined;
    if (page) groups.set(page, [...(groups.get(page) ?? []), rule]);
    try {
      collectPageAccess([rule]);
      valid.push(rule);
    } catch (error) {
      if (page) denied.add(page);
      errors.push({
        id: rule?.id ?? '<unknown>',
        ownerPlugin: rule?.ownerPlugin ?? '<unknown>',
        page,
        message:
          error instanceof Error
            ? error.message
            : 'Invalid page access declaration',
      });
    }
  }
  const duplicates = [...groups].filter(
    ([, declarations]) => declarations.length > 1,
  );
  for (const [page, declarations] of duplicates) {
    denied.add(page);
    errors.push(
      ...declarations.map(rule => ({
        id: rule.id,
        ownerPlugin: rule.ownerPlugin,
        page,
        message: `Duplicate page access policy for ${page}`,
      })),
    );
  }
  return { rules: valid.filter(rule => !denied.has(rule.page)), errors };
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
