import { createApiRef } from '@backstage/core-plugin-api';
import {
  createExtensionBlueprint,
  createExtensionDataRef,
} from '@backstage/frontend-plugin-api';
import type { SyncGroup } from '@ansible/portal-plugin-sdk/sync-resources';
import type { ComponentType, ReactNode } from 'react';

/** Only the owning feature can mark a failed target safe to offer for retry. */
export type PortalSyncOutcome = 'success' | 'attention' | 'retryable-failure';

/** One feature's currently authorized contribution to the shared Sync UI. */
export interface PortalSyncSection {
  groups: readonly SyncGroup[];
  busy?: boolean;
  /** Keep the shared dialog open for a batch owned solely by this contribution. */
  keepOpenOnRetry?: boolean;
  refresh: () => Promise<void>;
  start: (
    targetIds: string[],
    report: (
      targetId: string,
      outcome: PortalSyncOutcome,
      detail?: string,
    ) => void,
  ) => Promise<void>;
}

export interface PortalSyncContributorProps {
  children: (section?: PortalSyncSection) => ReactNode;
}

export const syncContributorDataRef = createExtensionDataRef<
  ComponentType<PortalSyncContributorProps>
>().with({ id: 'ansible.portal.sync-contributor.v1' });

export const portalSyncContributorsApiRef = createApiRef<{
  contributors: readonly ComponentType<PortalSyncContributorProps>[];
}>({ id: 'ansible.portal.sync-contributors.v1' });

/** Feature-owned contributors attach to the shared Sync collector in the host. */
export const SyncSectionBlueprint = createExtensionBlueprint({
  kind: 'sync-section',
  attachTo: { id: 'api:portal-rhdh/sync-resources', input: 'sections' },
  output: [syncContributorDataRef],
  factory(params: { component: ComponentType<PortalSyncContributorProps> }) {
    return [syncContributorDataRef(params.component)];
  },
});
