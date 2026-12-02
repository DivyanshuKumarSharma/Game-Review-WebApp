import { expect, signIn, test } from './helpers';

test('versus mode: pick two games, get a shareable comparison, swap them', async ({ page }) => {
  await page.goto('/versus');
  await page.getByRole('combobox', { name: 'Choose the first game' }).fill('doom');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/versus\/doom-2016$/);

  await page.getByRole('combobox', { name: 'Choose the second game' }).fill('limb');
  await page.getByRole('option', { name: /Limbo/ }).click();
  await expect(page).toHaveURL(/\/versus\/doom-2016\/limbo$/);
  await expect(page.getByRole('table', { name: 'Category scores compared' })).toBeVisible();
  await expect(page.getByText(/wins \d of 5 categories|Dead even/)).toBeVisible();

  await page.getByRole('button', { name: 'Swap games' }).click();
  await expect(page).toHaveURL(/\/versus\/limbo\/doom-2016$/);
});

test('signed-in players get a personal verdict in versus mode', async ({ page }) => {
  await signIn(page, 'ana', '/versus/red-dead-redemption-2/doom-2016');
  await expect(page.getByText('Your verdict')).toBeVisible();
  await expect(page.getByText('Play Red Dead Redemption 2.')).toBeVisible();
});

test('any signed-in player can add a missing game from RAWG', async ({ page }) => {
  await page.goto('/add-game');
  await expect(page).toHaveURL(/\/signin\?next=%2Fadd-game/);

  await signIn(page, 'ben', '/add-game');
  await page.getByLabel('Game title').fill('hades');
  await page.getByRole('button', { name: 'Search' }).click();
  const results = page.getByRole('list', { name: 'Search results' });
  await expect(results.getByText('Hades II')).toBeVisible();

  await results
    .getByRole('listitem')
    .filter({ has: page.getByText('Hades', { exact: true }) })
    .getByRole('button', { name: 'Add' })
    .click();
  await expect(page).toHaveURL(/\/games\/hades$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Hades' })).toBeVisible();
});

test('only admins see the manual add-game form', async ({ page }) => {
  await signIn(page, 'ben', '/add-game');
  await expect(page.getByRole('heading', { name: 'Find it on RAWG' })).toBeVisible();
  await expect(page.getByRole('heading', { name: /Add by hand/ })).toHaveCount(0);
});
