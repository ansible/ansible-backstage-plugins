/**
 * @jest-environment node
 */
import {
  assertCatalogModuleSliceAllowed,
  resetCatalogModuleSliceGuardForTests,
} from '@ansible/backstage-plugin-catalog-backend-module-aap';
import { assertContentCatalogEntryAllowed } from '@ansible/backstage-plugin-catalog-backend-module-content';

describe('sliceGuard', () => {
  afterEach(() => {
    resetCatalogModuleSliceGuardForTests();
  });

  it('allows split modules together', () => {
    expect(() => {
      assertCatalogModuleSliceAllowed('aap', 'aap');
      assertContentCatalogEntryAllowed('content');
    }).not.toThrow();
  });

  it('rejects shim with split modules', () => {
    assertCatalogModuleSliceAllowed('aap', 'aap');
    expect(() => assertCatalogModuleSliceAllowed('rhaap', 'all')).toThrow(
      /deprecated catalog-backend-module-rhaap/,
    );
  });

  it('rejects split after shim', () => {
    assertCatalogModuleSliceAllowed('rhaap', 'all');
    expect(() => assertCatalogModuleSliceAllowed('aap', 'aap')).toThrow(
      /while deprecated catalog-backend-module-rhaap/,
    );
  });

  it('allows repeated shim registration (idempotent)', () => {
    expect(() => {
      assertCatalogModuleSliceAllowed('rhaap', 'all');
      assertCatalogModuleSliceAllowed('rhaap', 'all');
    }).not.toThrow();
  });
});

it('allows the combined facade with a separate content contributor', () => {
  resetCatalogModuleSliceGuardForTests();
  try {
    assertCatalogModuleSliceAllowed('rhaap', 'all');
    expect(() =>
      assertContentCatalogEntryAllowed('content-contributor'),
    ).not.toThrow();
    expect(() => assertContentCatalogEntryAllowed('content')).toThrow(
      /either the default content module or its contributor/,
    );
  } finally {
    resetCatalogModuleSliceGuardForTests();
  }
});

it('allows the content owner with the deprecated AAP facade in either order', () => {
  for (const contentFirst of [true, false]) {
    resetCatalogModuleSliceGuardForTests();
    const entries = contentFirst ? ['content', 'all'] : ['all', 'content'];
    expect(() =>
      entries.forEach(slice =>
        slice === 'all'
          ? assertCatalogModuleSliceAllowed('rhaap', 'all')
          : assertContentCatalogEntryAllowed('content'),
      ),
    ).not.toThrow();
  }
  resetCatalogModuleSliceGuardForTests();
});
