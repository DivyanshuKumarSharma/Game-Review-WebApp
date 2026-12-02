import { expect, type Page, test as base } from '@playwright/test';
import { TEST_PASSWORD } from './fake-supabase/seed';

export const FAKE_SUPABASE = 'http://127.0.0.1:54329';

/** Every test starts from the seed data. */
export const test = base.extend({
  page: async ({ page, request }, use) => {
    await request.post(`${FAKE_SUPABASE}/__reset`);
    await use(page);
  },
});

export { expect };

export async function signIn(page: Page, username: 'ana' | 'ben' | 'cleo', next = '/') {
  await page.goto(`/signin?next=${encodeURIComponent(next)}`);
  await page.getByLabel('Email').fill(`${username}@example.test`);
  await page.getByLabel('Password').fill(TEST_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('button', { name: new RegExp(username) })).toBeVisible();
}
