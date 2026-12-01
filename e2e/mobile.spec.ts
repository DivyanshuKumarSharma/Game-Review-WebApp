import { expect, test } from './helpers';

test('on a phone, the mobile nav works and squads ask you to sign in', async ({ page }) => {
  await page.goto('/');
  const nav = page.getByRole('navigation', { name: 'Main (mobile)' });
  await expect(nav).toBeVisible();
  await nav.getByRole('link', { name: 'Squads' }).click();
  await expect(page).toHaveURL(/\/signin\?next=%2Fsquads/);
});

test('cards are tappable and nothing overflows sideways', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Stardew Valley' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Stardew Valley' })).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
