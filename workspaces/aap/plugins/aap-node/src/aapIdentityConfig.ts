/*
 * Copyright 2026 The Ansible plugin Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
import type { Config } from '@backstage/config';
import { AuthenticationError, InputError } from '@backstage/errors';
import { toUserEntityName } from '@ansible/aap-common';

export const CATALOG_PROVIDERS_RHAAP = 'catalog.providers.rhaap';
export const CATALOG_PROVIDERS_AAP = 'catalog.providers.aap';

/** Resolve the Catalog name shared by AAP sign-in and Controller access checks. */
export function resolveAapCatalogUserName(
  username: string,
  id: number,
  config?: Config,
): string {
  const multiOrgEnabled = isAapMultiOrgEnabled(config);
  if (multiOrgEnabled && (!Number.isSafeInteger(id) || id < 1)) {
    throw new AuthenticationError(
      'AAP user ID is required when multi-org mode is enabled',
    );
  }
  return toUserEntityName(username, id, { multiOrgEnabled });
}

export function envPublishesAapIdentity(env: Config): boolean {
  if (typeof env.has !== 'function' || !env.has('sync.orgsUsersTeams')) {
    return false;
  }
  return !(
    env.has('sync.orgsUsersTeams.enabled') &&
    env.getBoolean('sync.orgsUsersTeams.enabled') === false
  );
}

function identityEnvEntries(root: Config): Array<{ key: string; env: Config }> {
  return root
    .keys()
    .filter(key => envPublishesAapIdentity(root.getConfig(key)))
    .map(key => ({ key, env: root.getConfig(key) }));
}

function configuredOrgNames(env: Config): string[] {
  const raw = env.getOptional('orgs');
  let values: unknown[] = [];
  if (typeof raw === 'string') {
    values = raw.split(',');
  } else if (Array.isArray(raw)) {
    values = raw;
  }
  const names = values
    .filter((name): name is string => typeof name === 'string')
    .map(name => name.trim().toLowerCase())
    .filter(name => name.length > 0);
  const resolved = names.length > 0 ? names : ['default'];
  if (env.getOptionalBoolean('multiOrgEnabled') === true) {
    return resolved;
  }
  return [resolved[0]];
}

function organizationNames(envs: Config[]): string[] {
  const names = new Set<string>();
  for (const env of envs) {
    for (const name of configuredOrgNames(env)) {
      names.add(name);
    }
  }
  return [...names].sort((left, right) => left.localeCompare(right));
}

function sameOrganizationNames(left: string[], right: string[]): boolean {
  return (
    left.length === right.length &&
    left.every((name, index) => name === right[index])
  );
}

function identityPublishingRoot(config: Config): Config | undefined {
  const aap = config.getOptionalConfig(CATALOG_PROVIDERS_AAP);
  const rhaap = config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  if (aap && identityEnvEntries(aap).length > 0) {
    return aap;
  }
  if (rhaap && identityEnvEntries(rhaap).length > 0) {
    return rhaap;
  }
  return aap ?? rhaap;
}

function signInMultiOrgEnabled(config: Config): boolean {
  const aap = config.getOptionalConfig(CATALOG_PROVIDERS_AAP);
  const rhaap = config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  let identityEnvs: Array<{ key: string; env: Config }> = [];
  if (aap && identityEnvEntries(aap).length > 0) {
    identityEnvs = identityEnvEntries(aap);
  } else if (rhaap) {
    identityEnvs = identityEnvEntries(rhaap);
  }
  if (identityEnvs.length > 0) {
    return identityEnvs.some(
      entry => entry.env.getOptionalBoolean('multiOrgEnabled') === true,
    );
  }
  const providers = aap ?? rhaap;
  return (
    providers
      ?.keys()
      .some(
        key =>
          providers.getConfig(key).getOptionalBoolean('multiOrgEnabled') ===
          true,
      ) ?? false
  );
}

/**
 * True when legacy `catalog.providers.rhaap` publishes AAP users.
 * Git-only or job-template-only entries do not.
 */
export function legacyRootPublishesAapIdentity(config: Config): boolean {
  const rhaap = config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  if (!rhaap) {
    return false;
  }
  return identityEnvEntries(rhaap).length > 0;
}

/**
 * Sign-in, provisioning, membership, and catalog sync must share one identity
 * mode. Compare every identity-publishing environment, including different
 * keys. Content-only legacy entries are ignored. A single root is unchanged.
 */
export function assertNoConflictingAapIdentityMode(config: Config): void {
  const aap = config.getOptionalConfig(CATALOG_PROVIDERS_AAP);
  const rhaap = config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  const aapEnvs = aap ? identityEnvEntries(aap) : [];
  const rhaapEnvs = rhaap ? identityEnvEntries(rhaap) : [];
  if (aapEnvs.length === 0 && rhaapEnvs.length === 0) {
    return;
  }
  const signInMode = signInMultiOrgEnabled(config);
  for (const [rootName, entries] of [
    ['aap', aapEnvs],
    ['rhaap', rhaapEnvs],
  ] as const) {
    for (const { key, env } of entries) {
      const envMode = env.getOptionalBoolean('multiOrgEnabled') === true;
      if (envMode !== signInMode) {
        throw new InputError(
          `catalog.providers.${rootName}.${key}.multiOrgEnabled (${envMode}) disagrees with the sign-in identity mode (${signInMode}). Catalog sync, sign-in, provisioning, and membership must use the same identity mode.`,
        );
      }
    }
  }
  if (aapEnvs.length === 0 || rhaapEnvs.length === 0) {
    return;
  }
  const aapOrganizations = organizationNames(aapEnvs.map(entry => entry.env));
  const rhaapOrganizations = organizationNames(
    rhaapEnvs.map(entry => entry.env),
  );
  if (!sameOrganizationNames(aapOrganizations, rhaapOrganizations)) {
    throw new InputError(
      `catalog.providers.aap organizations (${aapOrganizations.join(
        ', ',
      )}) disagree with catalog.providers.rhaap organizations (${rhaapOrganizations.join(
        ', ',
      )}). Provisioning and membership must use the same organization list.`,
    );
  }
}

/**
 * AAP identity/auth/membership config is not slice-ALS-scoped.
 * Prefer `catalog.providers.aap`, then legacy `catalog.providers.rhaap`.
 */
export function getResolvedAapProvidersConfig(
  config: Config,
): Config | undefined {
  assertNoConflictingAapIdentityMode(config);
  return identityPublishingRoot(config);
}

/** Organization reservation scope shared by scheduled sync and first sign-in. */
export function getAapIdentityOrganizations(config: Config): string[] {
  const root = getResolvedAapProvidersConfig(config);
  if (!root) return [];
  const environments = root.keys().map(key => root.getConfig(key));
  const publishers = environments.filter(envPublishesAapIdentity);
  const scopedEnvironments = publishers.length > 0 ? publishers : environments;
  return [...new Set(scopedEnvironments.flatMap(configuredOrgNames))];
}

export function isAapMultiOrgEnabled(config?: Config): boolean {
  if (!config) {
    return false;
  }
  assertNoConflictingAapIdentityMode(config);
  return signInMultiOrgEnabled(config);
}
