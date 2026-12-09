import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

export interface Config {
  ansible?: {
    /** @visibility backend */
    devSpaces?: {
      /** @visibility backend */
      baseUrl?: string;
    };
    /** @visibility backend */
    creatorService?: {
      /** @visibility secret */
      baseUrl?: string;
      /** @visibility backend */
      port?: string;
    };
    /** @visibility backend */
    ee?: {
      /**
       * Trusted ID of the catalog provider that owns EE entity mutations.
       * @visibility backend
       */
      catalogProviderId?: string;
    };
    /**
     * Transitional read dependency; AAP owns these settings.
     * @visibility backend
     */
    rhaap?: {
      /** @visibility backend */
      baseUrl?: string;
      /** @visibility secret */
      token?: string;
      /** @visibility backend */
      checkSSL?: boolean;
    };
  };
  catalog?: {
    /** @visibility backend */
    eeBuild?: {
      /**
       * Exact authenticated service subjects allowed to dispatch EE builds.
       * Missing or empty denies all service callers. No wildcard matching.
       * @visibility backend
       */
      allowedServiceSubjects?: string[];
    };
    providers?: {
      /**
       * Transitional read dependency; the catalog modules own this configuration.
       * @visibility frontend
       */
      rhaap?: {
        [authEnv: string]: {
          schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
          sync?: {
            pahCollections?: {
              enabled?: boolean;
              repositories?: Array<{ name: string }>;
            };
            ansibleGitContents?: {
              providers?: {
                [provider: string]: Array<{
                  name: string;
                  host?: string;
                }>;
              };
            };
          };
        };
      };
    };
  };
}
