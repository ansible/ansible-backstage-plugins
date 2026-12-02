import { getResolvedCatalogProvidersConfig } from '@ansible/backstage-rhaap-common/catalog';
import {
  readSchedulerServiceTaskScheduleDefinitionFromConfig,
  type SchedulerServiceTaskScheduleDefinition,
} from '@backstage/backend-plugin-api';

import type { Config } from '@backstage/config';

export type PAHRepositoryConfig = {
  name: string;
  schedule: SchedulerServiceTaskScheduleDefinition | undefined;
};
export type PAHProviderConfig = {
  id: string;
  baseUrl: string;
  token: string;
  checkSSL: boolean;
  pahRepositories: PAHRepositoryConfig[];
};

/** Retain the legacy endpoint, first-provider selection, schedules and enable flag. */
export function readPahProviderConfigs(config: Config): PAHProviderConfig[] {
  const providers = getResolvedCatalogProvidersConfig(config, {
    validateIdentity: false,
  });
  if (!providers) return [];
  return providers.keys().flatMap(id => {
    const provider = providers.getConfig(id);
    if (
      provider.has('sync.pahCollections.enabled') &&
      !provider.getBoolean('sync.pahCollections.enabled')
    )
      return [];
    const repositories = provider.getOptionalConfigArray(
      'sync.pahCollections.repositories',
    );
    if (!repositories?.length) return [];
    const schedule = provider.has('sync.pahCollections.schedule')
      ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
          provider.getConfig('sync.pahCollections.schedule'),
        )
      : undefined;
    return [
      {
        id,
        baseUrl: config.getString('ansible.rhaap.baseUrl'),
        token: config.getString('ansible.rhaap.token'),
        checkSSL: config.getOptionalBoolean('ansible.rhaap.checkSSL') ?? true,
        pahRepositories: repositories.map(repository => ({
          name: repository.getString('name'),
          schedule: repository.has('schedule')
            ? readSchedulerServiceTaskScheduleDefinitionFromConfig(
                repository.getConfig('schedule'),
              )
            : schedule,
        })),
      },
    ];
  });
}
