import { useEffect, useRef, useState } from 'react';
import {
  discoveryApiRef,
  fetchApiRef,
  useApi,
} from '@backstage/core-plugin-api';
import type { SyncDialogProps } from '../../types';
import {
  loadContentSyncSources,
  SyncNowDialog,
  type ContentSyncSources,
} from '../SyncResources';

export function SyncDialog({
  open,
  onClose,
  onSyncsStarted,
  includeRegistries = false,
  onRegistrySettled,
  showNotification,
}: SyncDialogProps) {
  const discovery = useApi(discoveryApiRef);
  const fetchApi = useApi(fetchApiRef);
  const [sources, setSources] = useState<ContentSyncSources>();
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);

  useEffect(() => {
    if (!open) return undefined;
    let active = true;
    setSources(undefined);
    void loadContentSyncSources(discovery, fetchApi, {
      includeRegistries,
    }).then(result => {
      if (active) setSources(result);
    });
    return () => {
      active = false;
    };
  }, [open, discovery, fetchApi, includeRegistries]);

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
      if (selected.some(id => id.startsWith('registry:')))
        onRegistrySettled?.();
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
      groups={
        sources?.groups.filter(
          group =>
            group.value !== 'execution-environments' ||
            group.children.length > 0,
        ) ?? []
      }
      pending={pending}
      messages={sources ? [] : ['Loading sync sources…']}
      onCancel={onClose}
      onConfirm={selected => void start(selected)}
    />
  );
}
