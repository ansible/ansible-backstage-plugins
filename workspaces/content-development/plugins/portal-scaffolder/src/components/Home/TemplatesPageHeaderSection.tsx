import type { ReactNode } from 'react';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import { CatalogSyncHeader, useIsSuperuser } from '@ansible/portal-plugin-sdk';
import type { SyncProgressEntry } from '@ansible/portal-plugin-sdk';
import { TEMPLATE_TOOLTIP, TEMPLATE_DESCRIPTION } from './constants';

interface TemplatesPageHeaderSectionProps {
  onSyncClick: () => void;
  syncDisabled?: boolean;
  syncDisabledReason?: string;
  syncInProgress?: boolean;
  syncProgress?: SyncProgressEntry[];
  lastSyncTimes?: Array<{ label: string; time: string | null }>;
  actions?: ReactNode;
}

export const TemplatesPageHeaderSection = ({
  onSyncClick,
  syncDisabled = false,
  syncDisabledReason,
  syncInProgress = false,
  syncProgress,
  lastSyncTimes,
  actions,
}: TemplatesPageHeaderSectionProps) => {
  const syncPermission = useIsSuperuser();

  return (
    <CatalogSyncHeader
      title="Templates"
      tooltip={TEMPLATE_TOOLTIP}
      description={TEMPLATE_DESCRIPTION}
      onSyncClick={onSyncClick}
      syncPermission={syncPermission}
      syncDisabled={syncDisabled}
      syncDisabledReason={syncDisabledReason}
      syncInProgress={syncInProgress}
      syncProgress={syncProgress}
      lastSyncTimes={lastSyncTimes}
      actions={actions}
      descriptionExtra={
        <a
          href="https://red.ht/self-service-launch-template"
          target="_blank"
          rel="noopener noreferrer"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '4px',
            color: 'inherit',
            textDecoration: 'underline',
            fontSize: 'inherit',
          }}
        >
          Learn more <OpenInNewIcon style={{ fontSize: '0.875rem' }} />
        </a>
      }
    />
  );
};
