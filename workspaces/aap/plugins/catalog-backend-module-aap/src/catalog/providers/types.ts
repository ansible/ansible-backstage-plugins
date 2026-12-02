import type { SchedulerServiceTaskScheduleDefinition } from '@backstage/backend-plugin-api';

export type AapConfig = {
  id: string;
  baseUrl: string;
  token: string;
  checkSSL: boolean;
  schedule?: SchedulerServiceTaskScheduleDefinition;
  multiOrgEnabled: boolean;
  organizations: string[];
  surveyEnabled?: boolean;
  jobTemplateLabels?: string[];
  jobTemplateExcludeLabels?: string[];
};
