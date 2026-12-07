import type { Page } from '@playwright/test';
import { test, expect } from '../../fixtures/auth-context';
import {
  nativeTemplatesPath,
  openNativeTemplateImport,
} from '../../utils/native-scaffolder';

function eeTab(page: Page, name: string) {
  return page
    .getByRole('tab', { name, exact: true })
    .or(page.getByRole('link', { name, exact: true }));
}

test.describe('Native Execution Environment navigation', () => {
  test('opens Images and Definitions from the EE page', async ({ page }) => {
    await page.goto('/content/ee', { waitUntil: 'domcontentloaded' });

    await eeTab(page, 'Definitions').click();
    await expect(page).toHaveURL('/content/ee/definitions');
    await eeTab(page, 'Images').click();
    await expect(page).toHaveURL('/content/ee/images');
  });

  test('keeps legacy catalog and filtered Create bookmarks working', async ({
    page,
  }) => {
    await page.goto(
      '/self-service/ee/catalog?filters%5Btext%5D=network#catalog',
    );
    await expect(page).toHaveURL(
      url =>
        url.pathname === '/content/ee/definitions' &&
        url.searchParams.get('filters[text]') === 'network' &&
        url.hash === '#catalog',
    );

    await page.goto(
      '/self-service/ee/create?filters%5Btype%5D=execution-environment&filters%5Buser%5D=all#create',
    );
    await expect(page).toHaveURL(
      url =>
        url.pathname === nativeTemplatesPath &&
        url.searchParams.get('filters[tags]') === 'execution-environment' &&
        url.searchParams.get('filters[user]') === 'all' &&
        url.hash === '#create',
    );
    await expect(page.getByPlaceholder('Search')).toBeVisible();
  });

  test('opens Catalog Import from the native Templates header', async ({
    page,
  }) => {
    await openNativeTemplateImport(page);
  });
});
