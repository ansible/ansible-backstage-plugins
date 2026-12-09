import { expect, test } from '../../fixtures/auth-context';
import {
  nativeTemplatesPath,
  openNativeTemplateImport,
} from '../../utils/native-scaffolder';
import { navigateToTemplatesPage } from '../../utils/templates-navigation.spec';

test.describe('Native Templates catalog', () => {
  test('opens Templates from the old catalog bookmark', async ({ page }) => {
    await page.goto('/self-service/catalog?filters%5Btext%5D=automation', {
      waitUntil: 'domcontentloaded',
    });
    await expect(page).toHaveURL(
      url =>
        url.pathname === nativeTemplatesPath &&
        url.searchParams.get('filters[text]') === 'automation',
    );
    await expect(page.getByPlaceholder('Search')).toHaveValue('automation');
  });

  test('shows Sync Now in the native Templates header', async ({ page }) => {
    await navigateToTemplatesPage(page);
    const sync = page.getByRole('button', { name: 'Sync Now' });
    await expect(sync).toBeVisible();
    await sync.click();

    const dialog = page.getByRole('dialog');
    await expect(
      dialog.getByText('Job Templates', { exact: true }),
    ).toBeVisible();
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    await expect(dialog).toBeHidden();
  });

  test('uses the Add template action to open Catalog Import', async ({
    page,
  }) => {
    await openNativeTemplateImport(page);
  });

  test('writes the native Templates search filter to the URL', async ({
    page,
  }) => {
    await navigateToTemplatesPage(page);
    await page.getByPlaceholder('Search').fill('automation');
    await expect(page).toHaveURL(
      url =>
        url.pathname === nativeTemplatesPath &&
        url.searchParams.get('filters[text]') === 'automation',
    );
  });
});
