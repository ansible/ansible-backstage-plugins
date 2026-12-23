import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

/**
 * Operator migration: copy PAH/Git sync sections from `catalog.providers.rhaap.<env>`
 * to `catalog.providers.content.<env>`. Legacy `rhaap` keys remain supported
 * as a compatibility fallback independently of the retired compatibility package.
 */
export interface Config {
  catalog?: {
    providers?: {
      /** @visibility frontend */
      content?: {
        [authEnv: string]: {
          multiOrgEnabled?: boolean;
          orgs?: string | string[];
          sync?: {
            pahCollections?:
              | {
                  enabled: false;
                  repositories?: Array<{
                    name: string;
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                }
              | {
                  enabled: true;
                  repositories: Array<{
                    name: string;
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                };
            ansibleGitContents?: {
              enabled?: boolean;
              schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
              providers?: {
                github?: Array<{
                  /** @visibility frontend */
                  name: string;
                  /** @visibility frontend */
                  host?: string;
                  checkSSL?: boolean;
                  orgs: Array<{
                    /** @visibility frontend */
                    name: string;
                    branches?: Array<string>;
                    tags?: Array<string>;
                    galaxyFilePaths?: Array<string>;
                    crawlDepth?: number;
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                }>;
                gitlab?: Array<{
                  /** @visibility frontend */
                  name: string;
                  /** @visibility frontend */
                  host?: string;
                  checkSSL?: boolean;
                  orgs: Array<{
                    /** @visibility frontend */
                    name: string;
                    branches?: Array<string>;
                    tags?: Array<string>;
                    galaxyFilePaths?: Array<string>;
                    crawlDepth?: number;
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                }>;
              };
            };
          };
        };
      };
      /** Legacy fallback; selected only when the owner-specific root is absent.
       * @visibility frontend
       */
      rhaap?: {
        [authEnv: string]: {
          /**
           * Enable multi-org namespace scoping.
           * When false (default), only the first org is synced in the default namespace.
           * When true, all configured orgs are synced with org-scoped namespaces.
           * @default false
           */
          multiOrgEnabled?: boolean;
          orgs?: string | string[];
          sync?: {
            pahCollections?:
              | {
                  enabled: false;
                  repositories?: Array<{
                    /** Name of the PAH repository to sync collections from */
                    name: string;
                    /** Optional repository-specific schedule. Falls back to top-level schedule if not provided */
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                  /** Default schedule for all repositories that don't have their own schedule */
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                }
              | {
                  enabled: true;
                  repositories: Array<{
                    /** Name of the PAH repository to sync collections from */
                    name: string;
                    /** Optional repository-specific schedule. Falls back to top-level schedule if not provided */
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                  /** Default schedule for all repositories that don't have their own schedule */
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                };
            ansibleGitContents?: {
              /** @default true */
              enabled?: boolean;
              /**
               * Default schedule for all providers if not specified at the org level
               * This is used as a fallback when an org doesn't have its own schedule defined
               */
              schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
              providers?: {
                github?: Array<{
                  /**
                   * Canonical name for easy identification of this source host
                   * @visibility frontend
                   */
                  name: string;
                  /**
                   * The host URL for the SCM provider
                   * @default 'github.com'
                   * @visibility frontend
                   */
                  host?: string;
                  orgs: Array<{
                    /** @visibility frontend */
                    name: string;
                    branches?: Array<string>;
                    tags?: Array<string>;
                    galaxyFilePaths?: Array<string>;
                    /** @default 5 */
                    crawlDepth?: number;
                    /**
                     * Schedule for syncing this organization
                     * If not provided, falls back to the common schedule at ansibleGitContents level
                     */
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                }>;
                gitlab?: Array<{
                  /**
                   * Canonical name for easy identification of this source host
                   * @visibility frontend
                   */
                  name: string;
                  /**
                   * The host URL for the SCM provider
                   * @default 'gitlab.com'
                   * @visibility frontend
                   */
                  host?: string;
                  orgs: Array<{
                    /** @visibility frontend */
                    name: string;
                    branches?: Array<string>;
                    tags?: Array<string>;
                    galaxyFilePaths?: Array<string>;
                    /** @default 5 */
                    crawlDepth?: number;
                    /**
                     * Schedule for syncing this group
                     * If not provided, falls back to the common schedule at ansibleGitContents level
                     */
                    schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                  }>;
                }>;
              };
            };
          };
        };
      };
    };
  };
  /**
   * Optional for Git-only content. `baseUrl` and `token` are required at
   * runtime when an enabled PAH repository is configured.
   */
  ansible?: {
    /** @visibility backend */
    rhaap?: {
      /** @visibility backend */
      baseUrl?: string;
      /** @visibility secret */
      token?: string;
      /** @visibility backend */
      checkSSL?: boolean;
    };
  };
}
