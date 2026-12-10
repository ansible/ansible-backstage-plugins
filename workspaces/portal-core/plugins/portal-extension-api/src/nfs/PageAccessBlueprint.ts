import type { ApiHolder } from '@backstage/core-plugin-api';
import {
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import type { PermissionRequirement } from '@ansible/portal-extension-common';
import { PORTAL_CONTRIBUTIONS_ATTACHMENT } from './contributions';

/** Discovery eligibility only; pages and backends retain their access checks. */
export interface PageAccessParams {
  page: string;
  authorization:
    | { type: 'permission'; requirement: PermissionRequirement }
    | {
        type: 'custom';
        check: (context: { apis: ApiHolder }) => boolean | Promise<boolean>;
      };
}

export interface PageAccessDescriptor extends PageAccessParams {
  id: string;
  ownerPlugin: string;
}

export const pageAccessDataRef =
  createExtensionDataRef<PageAccessDescriptor>().with({
    id: 'ansible.portal.page-access.v1',
  });

/** Feature owners declare access by page ID, independently of its route or placement. */
export const PageAccessBlueprint = createExtensionBlueprint({
  kind: 'page-access',
  attachTo: { id: PORTAL_CONTRIBUTIONS_ATTACHMENT, input: 'pageAccess' },
  output: [pageAccessDataRef],
  factory(params: PageAccessParams, { node }) {
    return [
      pageAccessDataRef({
        ...params,
        id: node.spec.id,
        ownerPlugin: node.spec.plugin.id,
      }),
    ];
  },
});
