import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run the production build (`vite preview`, with the same
// security headers as Vercel) against the fake Supabase server, so they're
// fast, deterministic and need no secrets. PW_CHANNEL=msedge (or chrome) uses
// an installed browser instead of Playwright's own Chromium.

const channel = process.env.PW_CHANNEL || undefined;
const FAKE_SUPABASE = 'http://127.0.0.1:54329';

export default defineConfig({
  testDir: 'e2e',
  testMatch: '**/*.spec.ts',
  // Tests share the fake backend and reset it before each test, so run them in order.
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], channel }, testIgnore: '**/mobile.spec.ts' },
    { name: 'mobile', use: { ...devices['Pixel 7'], channel }, testMatch: '**/mobile.spec.ts' },
  ],
  webServer: [
    {
      command: 'node e2e/fake-supabase/server.ts',
      url: `${FAKE_SUPABASE}/__health`,
      reuseExistingServer: !process.env.CI,
    },
    {
      command:
        'node node_modules/vite/bin/vite.js build --mode fake && node node_modules/vite/bin/vite.js preview --mode fake --port 4173 --strictPort',
      url: 'http://localhost:4173',
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
