export interface Config {
  ansible?: {
    ee?: {
      /** Use the built-in popup OAuth clients for native EE publishing. @visibility frontend */
      usePopupOAuth?: boolean;
    };
    rhaap?: {
      /** Private Automation Hub registry base URL. @visibility frontend */
      baseUrl?: string;
    };
  };
}
