import { expect, type Page } from '@playwright/test';

export const nativeTemplatesPath = '/create/templates';

export function nativeTemplateTitles(page: Page) {
  return page.locator('.MuiCard-root .BackstageItemCardHeader-root h4');
}

export function nativeTemplateCard(page: Page, title: string) {
  return page
    .locator('.MuiCard-root')
    .filter({
      has: page.getByText(title, { exact: true }),
    })
    .first();
}

export async function openNativeTemplateImport(page: Page) {
  await page.goto(nativeTemplatesPath, { waitUntil: 'domcontentloaded' });
  await page
    .getByRole('button', { name: 'Add template' })
    .or(page.getByRole('link', { name: 'Add template' }))
    .click();
  await expect(page).toHaveURL('/catalog-import');
  await expect(page.getByRole('button', { name: 'Analyze' })).toBeVisible();
}

export async function openNativeTemplate(page: Page, title: string) {
  const query = new URLSearchParams({ 'filters[text]': title });
  await page.goto(`${nativeTemplatesPath}?${query}`, {
    waitUntil: 'domcontentloaded',
  });
  await nativeTemplateCard(page, title)
    .getByTestId('template-card-actions--create')
    .click();
  await expect(page).toHaveURL(/\/create\/templates\/[^/]+\/[^/?#]+/);
}

export async function submitNativeWizard(page: Page) {
  const review = page.getByRole('button', { name: 'Review', exact: true });
  const next = page.getByRole('button', { name: 'Next', exact: true });
  for (let step = 0; step < 10; step++) {
    await expect(next.or(review)).toBeEnabled();
    if (await review.isVisible()) break;
    await next.click();
  }
  await review.click();
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page).toHaveURL(/\/create\/tasks\/[^/?#]+/);
}
