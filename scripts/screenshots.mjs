// Captures the README screenshots from the production build running against
// the fake Supabase server. Start both first:
//   npm run fake-supabase   and   npm run build:fake && npm run preview:fake
// then: PW_CHANNEL=msedge node scripts/screenshots.mjs
import { chromium } from '@playwright/test';

const BASE = process.env.BASE_URL ?? 'http://localhost:4173';
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
await fetch('http://127.0.0.1:54329/__reset', { method: 'POST' });

async function shot(path, file, { scrollTo, wait = 1200 } = {}) {
  await page.goto(BASE + path);
  await page.waitForLoadState('networkidle');
  if (scrollTo) await page.locator(scrollTo).first().scrollIntoViewIfNeeded();
  await page.waitForTimeout(wait);
  await page.screenshot({ path: `docs/screenshots/${file}.png` });
  console.log('saved', file);
}

await shot('/', 'home');

await page.goto(`${BASE}/signin?next=/`);
await page.getByLabel('Email').fill('ana@example.test');
await page.getByLabel('Password').fill('correct-horse-42');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByRole('button', { name: /ana/ }).waitFor();

await page.goto(`${BASE}/squads/40000000-0000-4000-8000-000000000001`);
await page.waitForLoadState('networkidle');
await page.getByRole('listitem').filter({ has: page.getByText('group fit') }).first().getByRole('button', { name: 'Vote' }).click();
await page.getByRole('button', { name: 'Spin for us' }).click();
await page.getByText("Tonight you're playing").waitFor();
await page.waitForTimeout(600);
await page.screenshot({ path: 'docs/screenshots/squad.png' });
console.log('saved squad');

await shot('/games/red-dead-redemption-2', 'game', { scrollTo: 'section[aria-labelledby="reviews-heading"]' });
await shot('/versus/red-dead-redemption-2/doom-2016', 'versus', { scrollTo: 'table' });
await shot('/for-you', 'for-you');

await browser.close();
