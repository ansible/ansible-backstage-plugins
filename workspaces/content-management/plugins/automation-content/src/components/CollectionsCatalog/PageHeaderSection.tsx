import { CatalogSyncHeader, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import type { CatalogSyncHeaderProps } from '@ansible/portal-plugin-sdk';
import { COLLECTION_TOOLTIP, COLLECTION_DESCRIPTION } from './constants';

export type PageHeaderSectionProps = Omit<
  CatalogSyncHeaderProps,
  'title' | 'tooltip' | 'description' | 'syncPermission'
>;

export const PageHeaderSection = ({
  onSyncClick,
  syncDisabled = false,
  syncDisabledReason,
  syncInProgress = false,
  syncProgress,
}: PageHeaderSectionProps) => {
  const syncPermission = useIsSuperuser();

  return (
    <CatalogSyncHeader
      title="Collections"
      tooltip={COLLECTION_TOOLTIP}
      description={COLLECTION_DESCRIPTION}
      onSyncClick={onSyncClick}
      syncPermission={syncPermission}
      syncDisabled={syncDisabled}
      syncDisabledReason={syncDisabledReason}
      syncInProgress={syncInProgress}
      syncProgress={syncProgress}
    />
  );
};
