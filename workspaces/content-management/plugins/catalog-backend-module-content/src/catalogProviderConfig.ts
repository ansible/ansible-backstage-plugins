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

export const CATALOG_PROVIDERS_CONTENT = 'catalog.providers.content';
export const CATALOG_PROVIDERS_RHAAP = 'catalog.providers.rhaap';
const catalogProvidersRootStorage = new AsyncLocalStorage<string>();
export function runWithCatalogProvidersConfigRoot<T>(
  providersRoot: string,
  fn: () => T,
): T {
  return catalogProvidersRootStorage.run(providersRoot, fn);
}
export function getCatalogProvidersConfigRoot(): string {
  return catalogProvidersRootStorage.getStore() ?? CATALOG_PROVIDERS_RHAAP;
}
export function getResolvedCatalogProvidersConfig(
  config: Config,
  _options?: { validateIdentity?: false },
): Config | undefined {
  const primaryRoot = getCatalogProvidersConfigRoot();
  const primaryConfig = config.getOptionalConfig(primaryRoot);
  if (primaryConfig) return primaryConfig;
  if (primaryRoot !== CATALOG_PROVIDERS_RHAAP)
    return config.getOptionalConfig(CATALOG_PROVIDERS_RHAAP);
  return undefined;
}
