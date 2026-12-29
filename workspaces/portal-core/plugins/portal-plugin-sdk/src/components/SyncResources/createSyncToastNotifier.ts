import type { ReactNode } from 'react';
import type { ShowNotificationOptions } from '../../notifications/types';

export function createSyncToastNotifier(toastApi: {
  post(options: {
    title: string;
    description?: ReactNode;
    status?: 'danger' | 'info' | 'success' | 'warning';
    timeout?: number;
  }): unknown;
}) {
  return ({
    title,
    description,
    severity,
    autoHideDuration,
  }: ShowNotificationOptions): string => {
    toastApi.post({
      title,
      description,
      status: severity === 'error' ? 'danger' : severity,
      timeout:
        autoHideDuration === 0 ? undefined : (autoHideDuration ?? 15_000),
    });
    return title;
  };
}
