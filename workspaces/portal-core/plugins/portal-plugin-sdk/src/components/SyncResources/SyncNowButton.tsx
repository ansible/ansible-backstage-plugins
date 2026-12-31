import type { ReactNode } from 'react';
import { Box, ButtonIcon, Flex, Text } from '@backstage/ui';
import Tooltip from '@mui/material/Tooltip';
import { useTheme } from '@mui/material/styles';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import {
  RiCheckboxCircleFill,
  RiRefreshLine,
  RiTimeLine,
} from '@remixicon/react';
import styles from './SyncNow.module.css';
import { formatTimeAgo } from '../../utils/timeUtils';

export interface SyncNowLastSyncTime {
  id?: string;
  label: string;
  time: string | null;
  inProgress?: boolean;
}

interface SyncBatchProgress {
  total: number;
  finished: number;
  attention: number;
}

export interface SyncNowButtonProps {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  checkingPermission?: boolean;
  disabledReason?: string;
  lastSyncTimes?: readonly SyncNowLastSyncTime[];
  statusGroups?: readonly {
    id?: string;
    label: string;
    rows: SyncNowLastSyncTime[];
    unavailableReason?: string;
  }[];
  progress?: SyncBatchProgress;
  onStatusOpen?: () => void;
}

function formatSourceTime(time: string | null): string {
  if (!time) return 'Never synced';
  const elapsed = Date.now() - Date.parse(time);
  if (elapsed < 60_000) return 'Just now';
  const relative = new Intl.RelativeTimeFormat('en');
  if (elapsed < 3_600_000) {
    return relative.format(-Math.floor(elapsed / 60_000), 'minute');
  }
  if (elapsed < 86_400_000) {
    return relative.format(-Math.floor(elapsed / 3_600_000), 'hour');
  }
  return formatTimeAgo(time);
}

function BatchProgress({ progress }: { progress: SyncBatchProgress }) {
  const { finished, total, attention } = progress;
  const percent = Math.floor((finished / total) * 100);
  let label = attention ? 'Sync finished with issues' : 'Sync completed';
  if (finished < total) label = 'Syncing';
  return (
    <Flex direction="column" gap="1" pb="3">
      <Flex justify="between">
        <Text weight="bold">{label}</Text>
        <Text weight="bold">{percent}%</Text>
      </Flex>
      <Text variant="body-small" color="secondary">
        {finished} of {total} sync {total === 1 ? 'item' : 'items'} finished
        {attention > 0 && ` · ${attention} need attention`}
      </Text>
      <progress
        aria-label="Selected sync progress"
        value={finished}
        max={total}
        style={{ width: '100%' }}
      />
    </Flex>
  );
}

/** Sync action button with progress and last-sync details. */
export function SyncNowButton({
  onClick,
  disabled = false,
  loading = false,
  checkingPermission = false,
  disabledReason,
  lastSyncTimes = [],
  statusGroups,
  progress,
  onStatusOpen,
}: Readonly<SyncNowButtonProps>) {
  const theme = useTheme();
  const synced = lastSyncTimes.filter(
    (entry): entry is SyncNowLastSyncTime & { time: string } =>
      Boolean(entry.time),
  );
  let tooltipTitle: ReactNode = '';
  if (checkingPermission) {
    tooltipTitle = 'Checking permissions...';
  } else if (statusGroups?.length) {
    const syncing =
      loading ||
      statusGroups.some(group => group.rows.some(entry => entry.inProgress)) ||
      Boolean(progress && progress.finished < progress.total);
    const showBatch =
      progress &&
      (progress.finished < progress.total || progress.attention > 0);
    tooltipTitle = (
      <div className={styles.lastSync}>
        <Flex direction="column" gap="2">
          <Text variant="body-small" color="secondary">
            {syncing
              ? 'Sync in progress'
              : 'Sync status across portal resources'}
          </Text>
          {showBatch ? (
            <BatchProgress progress={progress} />
          ) : (
            <Text variant="title-small" weight="bold">
              {syncing ? 'Syncing' : 'Last successful sync'}
            </Text>
          )}
          <Box role="separator" bg="neutral" height="1px">
            {null}
          </Box>
          {statusGroups.map(group => (
            <section key={group.id ?? group.label}>
              <Text variant="body-medium" weight="bold">
                {group.label}
              </Text>
              {group.unavailableReason && (
                <Text variant="body-small" color="secondary">
                  {group.unavailableReason}
                </Text>
              )}
              <Box as="dl" m="0">
                {group.rows.map(entry => {
                  const time = formatSourceTime(entry.time);
                  const historyIcon = entry.time
                    ? RiCheckboxCircleFill
                    : RiTimeLine;
                  const Icon = entry.inProgress ? RiRefreshLine : historyIcon;
                  return (
                    <Flex
                      key={entry.id ?? entry.label}
                      align="center"
                      justify="between"
                      gap="3"
                      mt="1"
                    >
                      <Box as="dt" minWidth="0">
                        <Flex gap="2" align="center">
                          <Flex shrink={false}>
                            <Text
                              color={
                                !entry.inProgress && entry.time
                                  ? 'success'
                                  : 'secondary'
                              }
                            >
                              <Icon aria-hidden="true" size={14} />
                            </Text>
                          </Flex>
                          <Text variant="body-medium">{entry.label}</Text>
                        </Flex>
                      </Box>
                      <Box
                        as="dd"
                        m="0"
                        shrink={false}
                        title={
                          entry.inProgress
                            ? `Last successful sync: ${time}`
                            : undefined
                        }
                        aria-label={
                          entry.inProgress
                            ? `In progress. Last successful sync: ${time}`
                            : undefined
                        }
                      >
                        <Text variant="body-small" color="secondary">
                          {entry.inProgress ? 'In progress' : time}
                        </Text>
                      </Box>
                    </Flex>
                  );
                })}
              </Box>
            </section>
          ))}
          {syncing && (
            <Text variant="body-small" color="secondary">
              Progress applies to selected sources. Other rows show their last
              successful sync.
            </Text>
          )}
        </Flex>
      </div>
    );
  } else if (disabledReason) {
    tooltipTitle = disabledReason;
  } else if (synced.length > 0) {
    tooltipTitle = (
      <div className={styles.lastSync}>
        <strong>Last synced</strong>
        <dl className={styles.syncTimes}>
          {synced.map(entry => (
            <div key={entry.id ?? entry.label} className={styles.syncTime}>
              <dt>
                <CheckCircleIcon className={styles.syncedIcon} />
                {entry.label}
              </dt>
              <dd>{formatTimeAgo(entry.time)}</dd>
            </div>
          ))}
        </dl>
      </div>
    );
  }

  const unavailable = disabled || loading;
  return (
    <Tooltip
      title={tooltipTitle}
      onOpen={onStatusOpen}
      describeChild
      arrow
      placement="bottom-end"
      slotProps={{
        tooltip: {
          style: {
            // Inline surface styles cannot be reset by another plugin's global MUI rules.
            width: 'min(400px, calc(100vw - 32px))',
            maxWidth: 'calc(100vw - 32px)',
            boxSizing: 'border-box',
            padding: 0,
            backgroundColor: theme.palette.background.paper,
            color: theme.palette.text.primary,
            borderRadius: 12,
            boxShadow: '0 4px 24px rgba(0,0,0,0.3)',
            border: `1px solid ${theme.palette.divider}`,
          },
        },
        arrow: { style: { color: theme.palette.background.paper } },
      }}
    >
      <ButtonIcon
        aria-label="Sync resources"
        variant="tertiary"
        size="small"
        icon={<RiRefreshLine />}
        isPending={loading}
        aria-disabled={unavailable || undefined}
        onPress={() => {
          if (!unavailable) onClick();
        }}
      />
    </Tooltip>
  );
}
