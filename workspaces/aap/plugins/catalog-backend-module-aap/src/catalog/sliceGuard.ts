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

import type { AapCatalogSlice } from './router';

export type CatalogModuleSlice = AapCatalogSlice;

const SHIM_MODULE_ID = 'rhaap';

// Each dynamic plugin bundle embeds its own copy of this module, so
// module-scope state cannot be shared across bundles.  A Symbol.for key
// on globalThis gives every copy the same Set, enabling cross-bundle
// conflict detection between the deprecated shim and the split modules.
const GUARD_KEY = Symbol.for('@ansible/catalog-module-slice-guard');
const guardStore = globalThis as unknown as Record<
  symbol,
  Set<CatalogModuleSlice> | undefined
>;
const activeSlices: Set<CatalogModuleSlice> = (guardStore[GUARD_KEY] ??=
  new Set<CatalogModuleSlice>());

/**
 * Reject duplicate AAP owners or content entries after the deprecated facade
 * delegates content registration to its separately installed owner.
 */
export function assertCatalogModuleSliceAllowed(
  moduleId: string,
  slice: CatalogModuleSlice,
): void {
  if (slice === 'all') {
    if (activeSlices.has('all')) {
      return;
    }
    const splitSlices = [...activeSlices].filter(s => s === 'aap');
    if (splitSlices.length > 0) {
      throw new Error(
        `[catalog] Cannot load deprecated catalog-backend-module-rhaap (moduleId: ${SHIM_MODULE_ID}) ` +
          `together with split catalog modules (${splitSlices.join(', ')}). ` +
          'Use mutually exclusive dynamic plugin bundles per catalog-module-research §4.5.',
      );
    }
    activeSlices.add('all');
    return;
  }

  if (activeSlices.has('all') && slice === 'aap') {
    throw new Error(
      `[catalog] Cannot load catalog module "${moduleId}" (slice: ${slice}) while ` +
        `deprecated catalog-backend-module-rhaap (moduleId: ${SHIM_MODULE_ID}) is active.`,
    );
  }

  activeSlices.add(slice);
}

/** Test-only reset. */
export function resetCatalogModuleSliceGuardForTests(): void {
  activeSlices.clear();
}
