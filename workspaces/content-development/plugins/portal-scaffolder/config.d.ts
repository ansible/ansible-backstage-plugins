export interface Config {
  /** Configurations for the Ansible plugin */
  ansible?: {
    /**
     * Feedback form configuration
     * @deepVisibility frontend
     */
    feedback?: {
      /**
       * Enable or disable the feedback form. Defaults to true.
       * @visibility frontend
       */
      enabled?: boolean;
    };
  };
}

/** Temporary 2537 evaluation loader; disabled unless explicitly enabled. */
export interface Config {
  portal?: {
    uiEvaluation?: {
      /** @visibility frontend */
      enabled?: boolean;
    };
  };
}
