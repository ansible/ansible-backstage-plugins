import { SchedulerServiceTaskScheduleDefinitionConfig } from '@backstage/backend-plugin-api';

/**
 * Operator migration: copy `catalog.providers.rhaap.<env>` sections to
 * `catalog.providers.aap.<env>` (AAP identity + job templates only).
 * Legacy `rhaap` keys remain supported as fallback independently of the retired compatibility package.
 */
export interface Config {
  catalog?: {
    providers?: {
      /** @visibility frontend */
      aap?: {
        [authEnv: string]: {
          multiOrgEnabled?: boolean;
          orgs?: string | string[];
          sync?: {
            orgsUsersTeams?:
              | {
                  enabled: false;
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                }
              | {
                  enabled?: true;
                  schedule: SchedulerServiceTaskScheduleDefinitionConfig;
                };
            jobTemplates?:
              | {
                  enabled: false;
                  labels?: Array<string>;
                  excludeLabels?: Array<string>;
                  surveyEnabled?: boolean;
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                }
              | {
                  enabled: true;
                  labels?: Array<string>;
                  excludeLabels?: Array<string>;
                  surveyEnabled?: boolean;
                  schedule: SchedulerServiceTaskScheduleDefinitionConfig;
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
            orgsUsersTeams?:
              | {
                  enabled: false;
                  schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
                }
              | {
                  enabled?: true;
                  schedule: SchedulerServiceTaskScheduleDefinitionConfig;
                };
            jobTemplates?: {
              enabled: boolean;
              labels?: Array<string>;
              excludeLabels?: Array<string>;
              surveyEnabled?: boolean;
              schedule?: SchedulerServiceTaskScheduleDefinitionConfig;
            };
          };
        };
      };
    };
  };
  ansible: {
    /** @visibility backend */
    rhaap: {
      /** @visibility backend */
      baseUrl: string;
      /** @visibility secret */
      token: string;
      /** @visibility backend */
      checkSSL?: boolean;
    };
  };
}
