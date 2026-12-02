import type { ReactNode } from 'react';
import { Button } from '@backstage/ui';
import Tooltip from '@mui/material/Tooltip';
import { useTheme } from '@mui/material/styles';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import { RiRefreshLine } from '@remixicon/react';
import styles from './SyncNow.module.css';
import { formatTimeAgo } from '@ansible/portal-plugin-sdk';

export interface SyncNowLastSyncTime {
  label: string;
  time: string | null;
}

export interface SyncNowButtonProps {
  onClick: () => void;
  disabled?: boolean;
  loading?: boolean;
  checkingPermission?: boolean;
  disabledReason?: string;
  lastSyncTimes?: readonly SyncNowLastSyncTime[];
}

/** Sync action button with progress and last-sync details. */
export function SyncNowButton({
  onClick,
  disabled = false,
  loading = false,
  checkingPermission = false,
  disabledReason,
  lastSyncTimes = [],
}: Readonly<SyncNowButtonProps>) {
  const theme = useTheme();
  const synced = lastSyncTimes.filter(
    (entry): entry is SyncNowLastSyncTime & { time: string } =>
      Boolean(entry.time),
  );
  let tooltipTitle: ReactNode = '';
  if (checkingPermission) {
    tooltipTitle = 'Checking permissions...';
  } else if (disabledReason) {
    tooltipTitle = disabledReason;
  } else if (synced.length > 0) {
    tooltipTitle = (
      <div className={styles.lastSync}>
        <strong>Last synced</strong>
        <dl className={styles.syncTimes}>
          {synced.map(entry => (
            <div key={entry.label} className={styles.syncTime}>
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
      <Button
        variant="secondary"
        size="small"
        style={{ height: 36, padding: '4px 12px' }}
        iconStart={<RiRefreshLine />}
        isPending={loading}
        aria-disabled={unavailable || undefined}
        className={unavailable ? styles.unavailable : undefined}
        onPress={() => {
          if (!unavailable) onClick();
        }}
      >
        Sync Now
      </Button>
    </Tooltip>
  );
}
