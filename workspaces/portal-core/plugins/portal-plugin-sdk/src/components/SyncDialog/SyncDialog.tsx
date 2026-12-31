import { useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import type { SyncDialogProps } from '../../types';
import {
  loadCatalogSyncSources,
  SyncNowDialog,
  type SyncSourceSet,
} from '../SyncResources';

export function SyncDialog({
  open,
  onClose,
  onSyncsStarted,
  showNotification,
}: SyncDialogProps) {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [sources, setSources] = useState<SyncSourceSet>();
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setSources(undefined);
    void loadCatalogSyncSources(discovery, fetchApi).then(result => {
      if (active) setSources(result);
    });
    return () => {
      active = false;
    };
  }, [open, discovery, fetchApi]);

  async function start(selected: string[]) {
    if (submitting.current) return;
    const targets = selected.flatMap(id => {
      const target = sources?.targets.get(id);
      return target ? [target] : [];
    });
    if (!targets.length) return;
    submitting.current = true;
    setPending(true);
    try {
      const results = await Promise.allSettled(
        targets.map(target => target.start()),
      );
      const tracking = results.flatMap(result =>
        result.status === 'fulfilled' ? result.value : [],
      );
      if (tracking.length) onSyncsStarted?.(tracking);
      results.forEach((result, index) => {
        if (result.status === 'rejected')
          showNotification?.({
            title: 'Sync could not be confirmed',
            description: `${targets[index].option.label}: ${String(result.reason)}`,
            severity: 'error',
          });
      });
      if (results.every(result => result.status === 'fulfilled')) onClose();
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <SyncNowDialog
      open={open}
      groups={sources?.groups ?? []}
      pending={pending}
      messages={sources ? [] : ['Loading sync sources…']}
      onCancel={onClose}
      onConfirm={selected => void start(selected)}
    />
  );
}
