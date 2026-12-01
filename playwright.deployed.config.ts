import { defineConfig, devices } from '@playwright/test';

// Read-only smoke tests against a real deployment (a Vercel preview or
// production), run by .github/workflows/post-deploy.yml. DEPLOY_URL is the
// deployment; VERCEL_AUTOMATION_BYPASS_SECRET gets past Vercel's preview
// protection if it's on.

const bypass = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;

export default defineConfig({
  testDir: 'e2e/deployed',
  testMatch: '**/*.deployed.ts',
  retries: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list']],
  use: {
    baseURL: process.env.DEPLOY_URL,
    extraHTTPHeaders: bypass ? { 'x-vercel-protection-bypass': bypass, 'x-vercel-set-bypass-cookie': 'true' } : {},
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.PW_CHANNEL || undefined } }],
});
