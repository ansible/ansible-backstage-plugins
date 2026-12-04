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
