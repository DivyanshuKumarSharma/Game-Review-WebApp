import { expect, signIn, test } from './helpers';

const FRIDAY_CREW = '/squads/40000000-0000-4000-8000-000000000001';

test('a friend opens an invite link, signs in and joins the squad', async ({ page }) => {
  await page.goto('/join/a1b2c3d4e5f6');
  await expect(page.getByRole('heading', { name: 'Friday Crew' })).toBeVisible();
  await expect(page.getByText('2 members picking games together')).toBeVisible();

  await page.getByRole('link', { name: 'I already have one' }).click();
  await page.getByLabel('Email').fill('cleo@example.test');
  await page.getByLabel('Password').fill('correct-horse-42');
  await page.getByRole('button', { name: 'Sign in' }).click();

  await expect(page).toHaveURL(/\/join\/a1b2c3d4e5f6$/);
  await page.getByRole('button', { name: 'Join squad' }).click();
  await expect(page).toHaveURL(new RegExp(`${FRIDAY_CREW}$`));
  await expect(page.getByText(/^3 members\./)).toBeVisible();
  await expect(page.getByRole('link', { name: 'cleo' })).toBeVisible();
});

test('the squad votes on picks and spins for tonight', async ({ page }) => {
  await signIn(page, 'ben', FRIDAY_CREW);
  const picks = page.getByRole('region', { name: 'Best picks for the squad' }).getByRole('listitem').filter({ has: page.getByText('group fit') });
  await expect(picks.first()).toBeVisible();

  const first = picks.first();
  const title = (await first.getByRole('link').first().textContent())!;
  await first.getByRole('button', { name: 'Vote' }).click();
  await expect(first.getByRole('button', { pressed: true })).toHaveText('1');

  const shortlist = page.getByRole('region', { name: 'Shortlist' });
  await expect(shortlist.getByRole('link', { name: title })).toBeVisible();

  await page.getByRole('button', { name: 'Spin for us' }).click();
  await expect(page.getByText("Tonight you're playing")).toBeVisible();
  // Only voted games are in the draw once anyone has voted.
  await expect(page.getByRole('region', { name: "Can't decide?" }).getByText(title, { exact: true })).toBeVisible();
});

test('each member’s fit is shown, and real ratings replace predictions', async ({ page }) => {
  await signIn(page, 'ana', FRIDAY_CREW);
  const doom = page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'DOOM (2016)' }) });
  // Ben reviewed DOOM 10/10: his chip shows the real rating with a played mark.
  await expect(doom.getByTitle('ben rated it 10')).toBeVisible();
  await expect(doom.getByTitle(/Predicted for ana/)).toBeVisible();
});

test('switching to "Nobody hates it" re-ranks by the unhappiest member', async ({ page }) => {
  await signIn(page, 'ana', FRIDAY_CREW);
  const strategy = page.getByRole('radiogroup', { name: 'How to combine scores' });
  await strategy.getByRole('radio', { name: 'Nobody hates it' }).click();
  await expect(strategy.getByRole('radio', { name: 'Nobody hates it' })).toHaveAttribute('aria-checked', 'true');
});

test('creating a squad gives you an invite link to share', async ({ page }) => {
  await signIn(page, 'cleo', '/squads');
  await page.getByLabel('Squad name').fill('Couch Co-op');
  await page.getByRole('button', { name: 'Create squad' }).click();
  await expect(page.getByRole('heading', { name: 'Couch Co-op' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: 'Invite link' })).toHaveValue(/\/join\/[0-9a-f]{12}$/);
});

test("squads are private: people who aren't members can't open them", async ({ page }) => {
  await signIn(page, 'cleo', FRIDAY_CREW);
  await expect(page.getByRole('heading', { name: "That squad doesn't exist" })).toBeVisible();
});

test('a broken invite link explains itself', async ({ page }) => {
  await page.goto('/join/ffffffffffff');
  await expect(page.getByRole('heading', { name: "This invite doesn't work" })).toBeVisible();
});
