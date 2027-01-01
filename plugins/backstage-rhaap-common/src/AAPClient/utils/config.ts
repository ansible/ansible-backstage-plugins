import { Config } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';

import { AnsibleConfig, CatalogConfig } from '../../types';

export const DEFAULT_AAP_REQUEST_TIMEOUT_MS = 300_000;
export const MAX_AAP_REQUEST_TIMEOUT_MS = 2_147_483_647;

export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') {
    end -= 1;
  }
  return value.slice(0, end);
}

export function getAnsibleConfig(config: Config): AnsibleConfig {
  const ansibleConfig = config.getConfig('ansible');
  const integrations = ScmIntegrations.fromConfig(config);
  const githubIntegration = integrations.github.list()[0]?.config;
  const gitlabIntegration = integrations.gitlab.list()[0]?.config;
  const requestTimeoutMs =
    ansibleConfig.getOptionalNumber('rhaap.requestTimeoutMs') ??
    DEFAULT_AAP_REQUEST_TIMEOUT_MS;
  if (
    !Number.isSafeInteger(requestTimeoutMs) ||
    requestTimeoutMs <= 0 ||
    requestTimeoutMs > MAX_AAP_REQUEST_TIMEOUT_MS
  ) {
    throw new Error(
      `ansible.rhaap.requestTimeoutMs must be an integer between 1 and ${MAX_AAP_REQUEST_TIMEOUT_MS}`,
    );
  }
  const ansibleConfigVales: AnsibleConfig = {
    devSpaces: {
      baseUrl: ansibleConfig.getOptionalString('devSpaces.baseUrl'),
    },
    automationHub: {
      baseUrl: ansibleConfig.getOptionalString('automationHub.baseUrl'),
    },
    rhaap: {
      baseUrl: ansibleConfig.getOptionalString('rhaap.baseUrl'),
      token: ansibleConfig.getOptionalString('rhaap.token'),
      checkSSL: ansibleConfig.getOptionalBoolean('rhaap.checkSSL') ?? true,
      requestTimeoutMs,
      showCaseLocation: {
        type: validateShowCaseType(
          ansibleConfig.getOptionalString('rhaap.showCaseLocation.type'),
        ),
        target: ansibleConfig.getOptionalString(
          'rhaap.showCaseLocation.target',
        ),
        gitBranch: ansibleConfig.getOptionalString(
          'rhaap.showCaseLocation.gitBranch',
        ),
        gitUser: ansibleConfig.getOptionalString(
          'rhaap.showCaseLocation.gitUser',
        ),
        gitEmail: ansibleConfig.getOptionalString(
          'rhaap.showCaseLocation.gitEmail',
        ),
      },
    },
    githubIntegration,
    gitlabIntegration,
    creatorService: ansibleConfig.has('creatorService')
      ? {
          baseUrl:
            ansibleConfig.getOptionalString('creatorService.baseUrl') ??
            'localhost',
          port:
            ansibleConfig.getOptionalString('creatorService.port') ?? '8000',
        }
      : undefined,
    feedback: {
      enabled: ansibleConfig.getOptionalBoolean('feedback.enabled') ?? false,
    },
  };
  return ansibleConfigVales;
}

export function getCatalogConfig(rootConfig: Config): CatalogConfig {
  const catalogRhaapConfig = rootConfig.getOptionalConfig(
    'catalog.providers.rhaap',
  );
  const catalogConfig: CatalogConfig = {
    organizations: [],
    surveyEnabled: undefined,
    jobTemplateLabels: [],
    jobTemplateExcludeLabels: [],
  };
  if (catalogRhaapConfig && typeof catalogRhaapConfig.keys === 'function') {
    catalogRhaapConfig.keys().forEach(key => {
      const config = catalogRhaapConfig.getConfig(key);
      try {
        catalogConfig.organizations = config
          .getString('orgs')
          .split(',')
          .map(o => o.toLocaleLowerCase());
      } catch (error) {
        catalogConfig.organizations = config
          .getStringArray('orgs')
          .map(o => o.toLocaleLowerCase());
      }
      catalogConfig.surveyEnabled = config.getOptionalBoolean(
        `sync.jobTemplates.surveyEnabled`,
      );
      catalogConfig.jobTemplateLabels =
        config.getOptionalStringArray(`sync.jobTemplates.labels`) ?? [];
      catalogConfig.jobTemplateExcludeLabels =
        config.getOptionalStringArray(`sync.jobTemplates.excludeLabels`) ?? [];
    });
  }
  return catalogConfig;
}

function validateShowCaseType(type: string | undefined): 'url' | 'file' {
  return type === 'url' || type === 'file' ? type : 'file';
}
