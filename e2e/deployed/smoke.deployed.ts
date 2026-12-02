import { expect, test } from '@playwright/test';

// Read-only checks against a real deployment. Nothing here signs in or
// changes data, so it's safe to run against production.

test('home loads real games under the CSP', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /Content Security Policy|Refused to/.test(m.text())) problems.push(m.text());
  });
  const response = await page.goto('/');
  expect(response?.status()).toBe(200);
  await expect(page.locator('#catalogue article').first()).toBeVisible();
  expect(problems).toEqual([]);
});

test('production security headers are present', async ({ request, baseURL }) => {
  const response = await request.get(baseURL!);
  const headers = response.headers();
  expect(headers['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(headers['strict-transport-security']).toContain('max-age=');
  expect(headers['x-content-type-options']).toBe('nosniff');
  expect(headers['x-frame-options']).toBe('DENY');
});

test('deep links work: a game page, the leaderboard and a 404', async ({ page }) => {
  await page.goto('/');
  const href = await page.locator('#catalogue article a').first().getAttribute('href');
  await page.goto(href!);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  await page.goto('/leaderboard');
  await expect(page.getByRole('heading', { name: "The community's best" })).toBeVisible();

  await page.goto('/this-page-does-not-exist');
  await expect(page.getByRole('heading', { name: "That page doesn't exist" })).toBeVisible();
});

// The publishable key ships in the JS bundle, so anyone can call the API with
// it. These are the requests an attacker would try; grants and row-level
// security must refuse every one. Set SUPABASE_URL and SUPABASE_ANON_KEY (both
// public values) as repository variables to enable these checks.
//
// They are built so they can't change data even if protection is missing:
// inserts carry an invalid id (refused for permissions when locked down,
// rejected as a bad UUID when not), and updates and deletes target an id that
// matches no row. A regression shows up as a failed assertion, never as damage.
const supabaseUrl = process.env.SUPABASE_URL;
const anonKey = process.env.SUPABASE_ANON_KEY;

test.describe('the public API key cannot change or read private data', () => {
  test.skip(!supabaseUrl || !anonKey, 'SUPABASE_URL and SUPABASE_ANON_KEY are not set');

  const NO_ROW = 'id=eq.00000000-0000-0000-0000-000000000000';
  const headers = () => ({ apikey: anonKey!, Authorization: `Bearer ${anonKey}`, Prefer: 'return=representation' });
  const api = (path: string) => `${supabaseUrl}/rest/v1/${path}`;
  const refused = (status: number) => expect([401, 403]).toContain(status);

  for (const table of ['games', 'reviews']) {
    test(`cannot insert, update or delete ${table}`, async ({ request }) => {
      refused((await request.post(api(table), { headers: headers(), data: { id: 'not-a-uuid', title: 'smoke' } })).status());
      refused((await request.patch(api(`${table}?${NO_ROW}`), { headers: headers(), data: { title: 'smoke' } })).status());
      refused((await request.delete(api(`${table}?${NO_ROW}`), { headers: headers() })).status());
    });
  }

  test('cannot read squads, votes or rate-limit counters', async ({ request }) => {
    for (const table of ['squads', 'squad_members', 'squad_votes', 'rate_limit_hits']) {
      refused((await request.get(api(`${table}?select=*`), { headers: headers() })).status());
    }
  });

  test('can still read the public catalogue', async ({ request }) => {
    const response = await request.get(api('games_with_stats?select=id&limit=1'), { headers: headers() });
    expect(response.status()).toBe(200);
  });
});
