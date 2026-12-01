import AxeBuilder from '@axe-core/playwright';
import { expect, signIn, test } from './helpers';

test('the home page lists the catalogue and search narrows it, keeping the query in the URL', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { name: /What are we playing/ })).toBeVisible();
  const cards = page.locator('#catalogue article');
  await expect(cards).toHaveCount(14);

  await page.getByLabel('Search games or developers').fill('stardew');
  await expect(cards).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Stardew Valley' })).toBeVisible();
  await expect(page).toHaveURL(/\?q=stardew/);
});

test('game pages have shareable URLs and show reviews to signed-out visitors', async ({ page }) => {
  await page.goto('/games/doom-2016');
  await expect(page.getByRole('heading', { level: 1, name: 'DOOM (2016)' })).toBeVisible();
  await expect(page.getByText('Pure speed')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Sign in to review' })).toBeVisible();
});

test('the leaderboard ranks by Bayesian average, not raw average', async ({ page }) => {
  await page.goto('/leaderboard');
  // Stardew (9.0 from 2 reviews) beats one-review 9s once small samples are pulled to the site mean.
  const podium = page.locator('ol').first().getByRole('heading', { level: 2 });
  await expect(podium.first()).toHaveText('Stardew Valley');
});

test('responses carry the production security headers', async ({ page }) => {
  const response = await page.goto('/');
  const headers = response!.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['content-security-policy']).toContain("script-src 'self'");
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
  expect(headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
});

test('the app runs under the CSP without violations', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (/Content Security Policy|Refused to/.test(message.text())) violations.push(message.text());
  });
  await signIn(page, 'ana', '/squads/40000000-0000-4000-8000-000000000001');
  await expect(page.getByRole('heading', { name: 'Friday Crew' })).toBeVisible();
  await page.goto('/games/red-dead-redemption-2');
  await expect(page.getByRole('img', { name: /score breakdown/ })).toBeVisible();
  expect(violations).toEqual([]);
});

test('unknown pages show a friendly 404', async ({ page }) => {
  await page.goto('/definitely-not-a-page');
  await expect(page.getByRole('heading', { name: "That page doesn't exist" })).toBeVisible();
  await page.goto('/games/not-a-real-game');
  await expect(page.getByRole('heading', { name: "That game doesn't exist" })).toBeVisible();
});

for (const path of ['/', '/games/doom-2016', '/leaderboard', '/for-you', '/versus/doom-2016/limbo', '/signin', '/signup']) {
  test(`no serious accessibility violations on ${path}`, async ({ page }) => {
    await page.goto(path);
    await page.locator('main').waitFor();
    await page.waitForLoadState('networkidle');
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    const serious = results.violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help} (${v.nodes.length} nodes, e.g. ${v.nodes[0]?.target.join(' ')})`);
    expect(serious).toEqual([]);
  });
}
