export interface Config {
  ansible?: {
    rhaap?: {
      /**
       * Load the signed-in user's Controller template access before rendering
       * native Catalog and Scaffolder.
       * @visibility frontend
       */
      enforceTemplateAccess?: boolean;
    };
  };
}
