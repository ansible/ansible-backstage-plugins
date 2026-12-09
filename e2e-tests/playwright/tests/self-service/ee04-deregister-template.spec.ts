import { test, expect } from '../../fixtures/auth-context';
import {
  nativeTemplateCard,
  nativeTemplatesPath,
} from '../../utils/native-scaffolder';

const EE_TEMPLATE_TITLE = process.env.EE_TEMPLATE_TITLE || 'Start from scratch';

test('Unregisters an imported EE template from native Catalog', async ({
  page,
}) => {
  await page.goto(nativeTemplatesPath, { waitUntil: 'domcontentloaded' });
  const card = nativeTemplateCard(page, EE_TEMPLATE_TITLE);
  const available = await card
    .waitFor({ state: 'visible', timeout: 15_000 })
    .then(
      () => true,
      () => false,
    );
  test.skip(
    !available,
    'The EE import scenario did not leave a template to unregister',
  );

  await card
    .getByRole('button', { name: 'Show template entity details' })
    .getByRole('link')
    .click();
  await expect(page).toHaveURL(/\/catalog\/[^/]+\/template\/[^/?#]+/);
  await page.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name: 'Unregister entity' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Delete Entity' })
    .click();
  await expect(page).toHaveURL(nativeTemplatesPath);
});
