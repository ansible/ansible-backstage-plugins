import type { ReactNode } from 'react';
import {
  NotificationProvider,
  NotificationStack,
  useNotifications,
} from '../../notifications';

function Content({ children }: Readonly<{ children: ReactNode }>) {
  const { notifications, removeNotification } = useNotifications();
  return (
    <>
      {children}
      <NotificationStack
        notifications={notifications}
        onClose={removeNotification}
      />
    </>
  );
}

/** Read from the same feature-owned store used by definition download actions. */
export function EEDefinitionsBoundary({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <NotificationProvider>
      <Content>{children}</Content>
    </NotificationProvider>
  );
}
