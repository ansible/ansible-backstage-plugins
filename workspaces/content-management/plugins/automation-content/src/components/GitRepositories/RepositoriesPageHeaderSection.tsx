import type { ReactNode } from 'react';
import { CatalogSyncHeader, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import type { SyncProgressEntry } from '@ansible/portal-plugin-sdk';
import { REPO_TOOLTIP, REPO_DESCRIPTION } from './constants';

interface RepositoriesPageHeaderSectionProps {
  onSyncClick: () => void;
  syncDisabled?: boolean;
  syncDisabledReason?: string;
  syncInProgress?: boolean;
  syncProgress?: SyncProgressEntry[];
  /** Extra action buttons rendered in the header alongside the sync button. */
  actions?: ReactNode;
}

export const RepositoriesPageHeaderSection = ({
  onSyncClick,
  syncDisabled = false,
  syncDisabledReason,
  syncInProgress = false,
  syncProgress,
  actions,
}: RepositoriesPageHeaderSectionProps) => {
  const syncPermission = useIsSuperuser();

  return (
    <CatalogSyncHeader
      title="Git Repositories"
      tooltip={REPO_TOOLTIP}
      description={REPO_DESCRIPTION}
      onSyncClick={onSyncClick}
      syncPermission={syncPermission}
      syncDisabled={syncDisabled}
      syncDisabledReason={syncDisabledReason}
      syncInProgress={syncInProgress}
      syncProgress={syncProgress}
      actions={actions}
    />
  );
};
