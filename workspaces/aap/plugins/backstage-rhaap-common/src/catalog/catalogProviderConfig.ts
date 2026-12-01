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
import { AsyncLocalStorage } from 'node:async_hooks';

import type { Config } from '@backstage/config';
import {
  CATALOG_PROVIDERS_AAP,
  CATALOG_PROVIDERS_RHAAP,
  assertNoConflictingAapIdentityMode,
  getResolvedAapProvidersConfig,
} from '@ansible/aap-node';

// Compatibility exports: identity policy is owned by AAP, independently of catalog.
export {
  CATALOG_PROVIDERS_AAP,
  CATALOG_PROVIDERS_RHAAP,
  assertNoConflictingAapIdentityMode,
  envPublishesAapIdentity,
  getResolvedAapProvidersConfig,
  isAapMultiOrgEnabled,
  legacyRootPublishesAapIdentity,
} from '@ansible/aap-node';

type CatalogModuleSlice =
  | 'all'
  | 'aap'
  | 'content'
  | 'content-contributor'
  | 'ee';

export const CATALOG_PROVIDERS_CONTENT = 'catalog.providers.content';

const catalogProvidersRootStorage = new AsyncLocalStorage<string>();

export function catalogProvidersConfigRootForSlice(
  slice: CatalogModuleSlice,
): string {
  switch (slice) {
    case 'aap':
      return CATALOG_PROVIDERS_AAP;
    case 'content':
    case 'ee':
      return CATALOG_PROVIDERS_CONTENT;
    case 'all':
    default:
      return CATALOG_PROVIDERS_RHAAP;
  }
}

export function runWithCatalogProvidersConfigRoot<T>(
  providersRoot: string,
  fn: () => T,
): T {
  return catalogProvidersRootStorage.run(providersRoot, fn);
}

export function getCatalogProvidersConfigRoot(): string {
  return catalogProvidersRootStorage.getStore() ?? CATALOG_PROVIDERS_RHAAP;
}

export function resolveCatalogProvidersConfig(
  config: Config,
  primaryRoot: string,
  options?: { validateIdentity?: boolean },
): Config | undefined {
  if (options?.validateIdentity !== false) {
    assertNoConflictingAapIdentityMode(config);
  }
  const primaryConfig = config.getOptionalConfig(primaryRoot);
  if (primaryConfig) {
    return primaryConfig;
  }
  if (primaryRoot !== CATALOG_PROVIDERS_RHAAP) {
    return config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  }
  return undefined;
}

/**
 * Resolves catalog provider env config for the active module slice.
 * Split modules fall back to legacy `catalog.providers.rhaap` when their key is unset.
 */
export function getResolvedCatalogProvidersConfig(
  config: Config,
  options?: { validateIdentity?: boolean },
): Config | undefined {
  return resolveCatalogProvidersConfig(
    config,
    getCatalogProvidersConfigRoot(),
    options,
  );
}

/**
 * Organization scope for a provider running inside a catalog slice.
 * Outside a slice, identity clients keep the AAP-then-legacy root.
 */
export function getProviderScopedCatalogConfig(
  config: Config,
): Config | undefined {
  const storedRoot = catalogProvidersRootStorage.getStore();
  if (storedRoot) {
    return resolveCatalogProvidersConfig(config, storedRoot);
  }
  return getResolvedAapProvidersConfig(config);
}
