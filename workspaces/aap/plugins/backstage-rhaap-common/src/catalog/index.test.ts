/**
 * @jest-environment node
 */
import { ConfigReader } from '@backstage/config';
import {
  CATALOG_PROVIDERS_AAP,
  CATALOG_PROVIDERS_CONTENT,
  CATALOG_PROVIDERS_RHAAP,
  catalogProvidersConfigRootForSlice,
  getCatalogProvidersConfigRoot,
  getResolvedAapProvidersConfig,
  getResolvedCatalogProvidersConfig,
  isAapMultiOrgEnabled,
  resolveCatalogProvidersConfig,
  runWithCatalogProvidersConfigRoot,
} from './index';

describe('legacy catalog configuration exports', () => {
  it('re-exports per-slice catalog provider config helpers', () => {
    expect(catalogProvidersConfigRootForSlice('aap')).toBe(
      CATALOG_PROVIDERS_AAP,
    );
    expect(catalogProvidersConfigRootForSlice('content')).toBe(
      CATALOG_PROVIDERS_CONTENT,
    );
    expect(getCatalogProvidersConfigRoot()).toBe(CATALOG_PROVIDERS_RHAAP);
    expect(
      runWithCatalogProvidersConfigRoot(CATALOG_PROVIDERS_AAP, () =>
        getCatalogProvidersConfigRoot(),
      ),
    ).toBe(CATALOG_PROVIDERS_AAP);
    expect(
      getResolvedCatalogProvidersConfig(new ConfigReader({}))?.keys(),
    ).toBeUndefined();
    expect(typeof getResolvedAapProvidersConfig).toBe('function');
    expect(typeof resolveCatalogProvidersConfig).toBe('function');
    expect(isAapMultiOrgEnabled()).toBe(false);
  });
});
