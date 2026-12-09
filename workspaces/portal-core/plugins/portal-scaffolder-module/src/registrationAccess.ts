export interface RegistrationAccessOptions {
  /**
   * An additional host UI check. Catalog Import and Add template still
   * require Backstage's catalog.entity.create permission.
   */
  useRegistrationAccess: () => { allowed: boolean; loading: boolean };
}

export function useUnrestrictedRegistrationAccess() {
  return { allowed: true, loading: false };
}
