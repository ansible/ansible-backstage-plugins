import type { PropsWithChildren } from 'react';
import {
  NotificationProvider,
  NotificationStack,
  useNotifications,
} from '@ansible/portal-plugin-sdk';

export {
  NotificationProvider,
  NotificationStack,
  useNotifications,
  notificationStore,
} from '@ansible/portal-plugin-sdk';
function Feedback({ children }: Readonly<PropsWithChildren>) {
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
/** Keep build results visible after the workflow returns to its originating page. */
export function BuildFeedback({ children }: Readonly<PropsWithChildren>) {
  return (
    <NotificationProvider>
      <Feedback>{children}</Feedback>
    </NotificationProvider>
  );
}
