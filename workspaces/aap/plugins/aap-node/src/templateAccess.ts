/** @public Name of the catalog rule for Controller IDs visible to one user. */
export const AAP_JOB_TEMPLATE_ID_RULE = 'AAP_JOB_TEMPLATE_ID_IN';

/** @public Marker shared by the Catalog module and permissions service. */
export const templatePermissionsMarker = Symbol.for(
  'ansible.aap.templatePermissions',
);

/** @public Whether a value is a valid Controller job template ID. */
export function isAapJobTemplateId(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
import {
  createServiceRef,
  type BackstageCredentials,
  type BackstageUserPrincipal,
} from '@backstage/backend-plugin-api';

type UserCredentials = BackstageCredentials<BackstageUserPrincipal>;

/** @public A session-scoped snapshot of Controller job template access. */
export interface AapTemplateAccessService {
  /** Refresh access, or clear it if the Controller token is absent. */
  refresh(
    credentials: UserCredentials,
    controllerToken: string | undefined,
  ): Promise<'ok' | 'unavailable'>;
  /** Read the current, unexpired template IDs for the same user session. */
  read(credentials: UserCredentials): Promise<number[]>;
}

/** @public Plugin-scoped service installed and consumed by the AAP backend. */
export const aapTemplateAccessServiceRef =
  createServiceRef<AapTemplateAccessService>({
    id: 'aap.templateAccess',
  });
