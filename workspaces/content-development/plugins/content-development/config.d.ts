export interface Config {
  ansible?: {
    rhaap?: {
      /** Private Automation Hub registry base URL. @visibility frontend */
      baseUrl?: string;
    };
  };
}
