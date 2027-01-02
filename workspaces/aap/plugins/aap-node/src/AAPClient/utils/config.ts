import { Config } from '@backstage/config';
import { ScmIntegrations } from '@backstage/integration';

import { AnsibleConfig, CatalogConfig } from '@ansible/aap-common';

const CATALOG_PROVIDERS_AAP = 'catalog.providers.aap';
const CATALOG_PROVIDERS_RHAAP = 'catalog.providers.rhaap';
export const DEFAULT_AAP_REQUEST_TIMEOUT_MS = 300_000;
export const MAX_AAP_REQUEST_TIMEOUT_MS = 2_147_483_647;

function resolveAapCatalogProvidersConfig(
  rootConfig: Config,
): Config | undefined {
  const aap = rootConfig.getOptionalConfig(CATALOG_PROVIDERS_AAP);
  if (aap && aap.keys().length > 0) {
    return aap;
  }
  return rootConfig.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
}

export function trimTrailingSlashes(value: string): string {
  let end = value.length;
  while (end > 0 && value[end - 1] === '/') {
    end -= 1;
  }
  return value.slice(0, end);
}

export function getAnsibleConfig(config: Config): AnsibleConfig {
  const integrations = ScmIntegrations.fromConfig(config);
  const ansibleConfig = config.getOptionalConfig('ansible');
  if (!ansibleConfig) {
    return {
      rhaap: {
        checkSSL: true,
        requestTimeoutMs: DEFAULT_AAP_REQUEST_TIMEOUT_MS,
        showCaseLocation: { type: 'file' },
      },
      githubIntegration: integrations.github.list()[0]?.config,
      gitlabIntegration: integrations.gitlab.list()[0]?.config,
      feedback: { enabled: false },
    };
  }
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
  const catalogRhaapConfig = resolveAapCatalogProvidersConfig(rootConfig);
  const catalogConfig: CatalogConfig = {
    organizations: [],
    surveyEnabled: undefined,
    jobTemplateLabels: [],
    jobTemplateExcludeLabels: [],
  };
  if (catalogRhaapConfig && typeof catalogRhaapConfig.keys === 'function') {
    catalogRhaapConfig.keys().forEach(key => {
      const config = catalogRhaapConfig.getConfig(key);
      catalogConfig.organizations = resolveActiveOrganizations(config);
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

function resolveOrganizations(config: Config): string[] {
  let allOrgs: string[] = [];
  if (typeof config.has === 'function' && !config.has('orgs')) {
    return ['default'];
  }
  try {
    allOrgs = config
      .getString('orgs')
      .split(',')
      .map(o => o.trim().toLowerCase())
      .filter(o => o.length > 0);
  } catch {
    try {
      allOrgs = config
        .getStringArray('orgs')
        .map(o => o.trim().toLowerCase())
        .filter(o => o.length > 0);
    } catch {
      // orgs is missing or invalid — fall through to default
    }
  }
  return allOrgs.length > 0 ? allOrgs : ['default'];
}

/** Resolve orgs for runtime use, honoring multiOrgEnabled single-org mode. */
export function resolveActiveOrganizations(config: Config): string[] {
  const allOrgs = resolveOrganizations(config);
  const multiOrgEnabled = config.getOptionalBoolean('multiOrgEnabled') ?? false;
  return multiOrgEnabled ? allOrgs : [allOrgs[0]];
}

/**
 * Returns configured organization names that are absent from the AAP payload.
 * Comparison is case-insensitive; returned names keep the configured spelling.
 */
export function findMissingConfiguredOrganizations(
  configuredOrganizations: readonly string[],
  fetchedOrganizationNames: readonly string[],
): string[] {
  const found = new Set(
    fetchedOrganizationNames.map(name => name.toLowerCase()),
  );
  return configuredOrganizations.filter(
    orgName => !found.has(orgName.toLowerCase()),
  );
}
