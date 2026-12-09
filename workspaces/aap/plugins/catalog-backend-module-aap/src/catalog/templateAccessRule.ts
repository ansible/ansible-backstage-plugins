import {
  AAP_JOB_TEMPLATE_ID_RULE,
  isAapJobTemplateId,
} from '@ansible/aap-node';
import { catalogEntityPermissionResourceRef } from '@backstage/plugin-catalog-node/alpha';
import type { CatalogPermissionRule } from '@backstage/plugin-catalog-backend/alpha';
import { createPermissionRule } from '@backstage/plugin-permission-node';
import { z } from 'zod';

export const aapJobTemplateAccessRule: CatalogPermissionRule<{
  ids: number[];
}> = createPermissionRule<
  typeof catalogEntityPermissionResourceRef,
  { ids: number[] }
>({
  name: AAP_JOB_TEMPLATE_ID_RULE,
  description:
    'Match job template IDs returned by Controller for the current user',
  resourceRef: catalogEntityPermissionResourceRef,
  paramsSchema: z.object({ ids: z.array(z.number().int().positive()).min(1) }),
  apply: (entity, { ids }) => {
    const id = entity.metadata.aapJobTemplateId;
    return isAapJobTemplateId(id) && ids.includes(id);
  },
  toQuery: ({ ids }) => ({
    key: 'metadata.aapJobTemplateId',
    values: ids.map(String),
  }),
});
