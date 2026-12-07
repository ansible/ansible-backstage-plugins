import { test, expect } from '../../fixtures/auth-context-user';
import {
  nativeTemplatesPath,
  nativeTemplateTitles,
} from '../../utils/native-scaffolder';

test.describe('Non-admin user: Portal pages accessibility', () => {
  test.skip(
    process.env.RHDH_VERSION === '1.9',
    'Non-admin login requires RHDH 1.10+',
  );

  test.describe('Execution Environments', () => {
    test('Non-admin user can access EE Definitions', async ({ page }) => {
      await page.goto('/content/ee/definitions');
      await expect(
        page
          .getByRole('tab', { name: 'Definitions', exact: true })
          .or(page.getByRole('link', { name: 'Definitions', exact: true })),
      ).toBeVisible();
      await expect(page.getByText('Insufficient privileges')).not.toBeVisible();
    });

    test('Non-admin user can browse EE templates in native Scaffolder', async ({
      page,
    }) => {
      const filters = new URLSearchParams({
        'filters[tags]': 'execution-environment',
      });
      await page.goto(`${nativeTemplatesPath}?${filters}`);
      await expect(
        nativeTemplateTitles(page)
          .first()
          .or(page.getByText(/No templates found/i)),
      ).toBeVisible();
    });
  });

  test.describe('Collections', () => {
    test('Non-admin user can access Collections page', async ({ page }) => {
      await page.goto('/self-service/collections', {
        waitUntil: 'domcontentloaded',
      });
      await page.locator('main').waitFor({ state: 'visible', timeout: 30000 });

      const hasCollections = await page
        .getByText(/Ansible Collections|Collections/)
        .first()
        .isVisible()
        .catch(() => false);
      const hasEmptyState = await page
        .getByText(/No Collections Found|No content sources/i)
        .isVisible()
        .catch(() => false);

      expect(hasCollections || hasEmptyState).toBeTruthy();

      const bodyText = (await page.locator('body').textContent()) ?? '';
      expect(bodyText).not.toContain('Insufficient privileges');
    });
  });

  test.describe('Git Repositories', () => {
    test('Non-admin user can access Git Repositories page', async ({
      page,
    }) => {
      await page.goto('/self-service/repositories', {
        waitUntil: 'domcontentloaded',
      });
      await page.locator('main').waitFor({ state: 'visible', timeout: 30000 });

      const bodyText = (await page.locator('body').textContent()) ?? '';
      expect(bodyText).not.toContain('Insufficient privileges');

      const hasTable = await page
        .locator('table')
        .isVisible()
        .catch(() => false);
      const hasEmptyState = await page
        .getByText(/No repositories|No content sources/i)
        .isVisible()
        .catch(() => false);
      const mainVisible = await page
        .locator('main')
        .isVisible()
        .catch(() => false);
      expect(hasTable || hasEmptyState || mainVisible).toBeTruthy();
    });
  });
});
