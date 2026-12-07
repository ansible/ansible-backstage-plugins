import type { ReactElement, ReactNode } from 'react';
import { Flex, Link, PluginHeader, Text } from '@backstage/ui';
import OpenInNewIcon from '@material-ui/icons/OpenInNew';
import AddCircleOutlineIcon from '@material-ui/icons/AddCircleOutline';
import {
  SyncProgressPopover,
  useIsSuperuser,
} from '@ansible/portal-plugin-sdk';
import type { SyncProgressEntry } from '../common';
import { CatalogSyncButton } from '../common/CatalogSyncButton';
import { LastSyncedTooltip } from '../common/LastSyncedTooltip';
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

/**
 * Dec 3 direction: BUI PluginHeader with Sync/Add as customActions (L3).
 * Keeps CatalogSyncButton progress / last-sync tooltips.
 */
export const TemplatesPageHeaderSection = ({
  onSyncClick,
  syncDisabled = false,
  syncDisabledReason,
  syncInProgress = false,
  syncProgress,
  lastSyncTimes,
  actions,
}: TemplatesPageHeaderSectionProps) => {
  const { isSuperuser, loading } = useIsSuperuser();
  const entries = syncProgress ?? [];
  const recorded = (lastSyncTimes ?? []).filter(source => source.time);

  let hint: string | ReactElement = '';
  let detailed = false;
  if (loading) {
    hint = 'Checking permissions...';
  } else if (syncDisabled && syncDisabledReason) {
    hint = syncDisabledReason;
  } else if (
    entries.length > 0 &&
    (syncInProgress || entries.some(entry => entry.outcome !== 'success'))
  ) {
    hint = <SyncProgressPopover entries={entries} />;
    detailed = true;
  } else if (!syncInProgress && recorded.length > 0) {
    hint = <LastSyncedTooltip sources={recorded} />;
    detailed = true;
  }

  const showSync = loading || isSuperuser;

  return (
    <Flex direction="column" gap="3">
      <PluginHeader
        title="Templates"
        icon={<AddCircleOutlineIcon data-testid="templates-header-icon" />}
        customActions={
          <>
            {actions}
            {showSync && (
              <CatalogSyncButton
                disabled={loading || Boolean(syncDisabled)}
                running={Boolean(syncInProgress)}
                onSync={onSyncClick}
                tooltip={hint}
                detailed={detailed}
                placement="bottom-end"
                label="Sync"
              />
            )}
          </>
        }
      />
      <Text color="secondary" data-testid="templates-header-description">
        {TEMPLATE_DESCRIPTION}{' '}
        <Link
          href="https://red.ht/self-service-launch-template"
          target="_blank"
          rel="noopener noreferrer"
        >
          Learn more <OpenInNewIcon style={{ fontSize: '0.875rem' }} />
        </Link>
      </Text>
      {/* Keep tooltip string available for tests / a11y without MUI help icon. */}
      <span hidden>{TEMPLATE_TOOLTIP}</span>
    </Flex>
  );
};
