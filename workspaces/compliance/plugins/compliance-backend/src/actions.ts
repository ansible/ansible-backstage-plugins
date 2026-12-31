import type { ActionsRegistryService } from '@backstage/backend-plugin-api/alpha';
import type {
  AuthService,
  PermissionsService,
} from '@backstage/backend-plugin-api';
import { NotAllowedError } from '@backstage/errors';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { scanReadPermission } from '@ansible/compliance-common';
import type { ComplianceDatabase } from './database/ComplianceDatabase';

export function registerComplianceActions(options: {
  actions: ActionsRegistryService;
  database: Pick<ComplianceDatabase, 'getRecentScans'>;
  auth: AuthService;
  permissions: PermissionsService;
}): void {
  options.actions.register({
    name: 'list-recent-scans',
    title: 'List recent compliance scans',
    description:
      'List up to 50 recent compliance scans from the local database.',
    visibilityPermission: scanReadPermission,
    attributes: { readOnly: true, idempotent: true, destructive: false },
    schema: {
      input: z => z.object({}),
      output: z =>
        z.object({
          scans: z.array(
            z.object({
              id: z.string(),
              profileId: z.string(),
              inventoryId: z.number(),
              status: z.string(),
              scanType: z.string(),
              startedAt: z.string(),
              completedAt: z.string().nullable(),
            }),
          ),
        }),
    },
    async action({ credentials }) {
      if (!options.auth.isPrincipal(credentials, 'user')) {
        throw new NotAllowedError('A user identity is required');
      }
      const [decision] = await options.permissions.authorize(
        [{ permission: scanReadPermission }],
        { credentials },
      );
      if (decision?.result !== AuthorizeResult.ALLOW) {
        throw new NotAllowedError(
          'Compliance scan read permission is required',
        );
      }
      const scans = await options.database.getRecentScans(50);
      return {
        output: {
          scans: scans
            .slice(0, 50)
            .map(
              ({
                id,
                profileId,
                inventoryId,
                status,
                scanType,
                startedAt,
                completedAt,
              }) => ({
                id,
                profileId,
                inventoryId,
                status,
                scanType,
                startedAt,
                completedAt,
              }),
            ),
        },
      };
    },
  });
}
