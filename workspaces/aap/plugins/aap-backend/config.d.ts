export interface Config {
  ansible?: {
    rhaap?: {
      /**
       * Leave organization membership resolution to an explicitly installed host
       * service factory. Defaults to false (use the AAP membership resolver).
       * Enable only alongside a trusted portal.active-organization implementation.
       * Startup fails if no explicit resolver factory is installed. The generic
       * configured-organization fallback does not satisfy this requirement.
       * The AAP client service remains installed in either mode.
       * @visibility backend
       */
      useHostOrganizationResolver?: boolean;
      /**
       * Enforce AAP Templates view permission and Controller visibility on native
       * Catalog and Scaffolder reads. Registers the AAP template access
       * endpoint and requires the AAP frontend module to publish access.
       * @visibility frontend
       */
      enforceTemplateAccess?: boolean;
    };
  };
}
