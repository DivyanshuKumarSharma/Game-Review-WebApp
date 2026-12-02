import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          environment: 'jsdom',
          include: ['src/**/*.test.{ts,tsx}'],
          setupFiles: ['./src/test/setup.ts'],
        },
      },
      {
        test: {
          name: 'server',
          environment: 'node',
          include: ['tests/db/**/*.test.ts', 'supabase/functions/**/*.test.ts'],
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.test.{ts,tsx}', 'src/test/**', 'src/main.tsx', 'src/vite-env.d.ts'],
      reporter: ['text', 'html', 'json-summary'],
      // The ranking, validation and helper logic is unit tested; pages are
      // covered by the Playwright suite instead, so gate on these files.
      thresholds: {
        'src/lib/scoring.ts': { lines: 90, functions: 90, branches: 75 },
        'src/lib/validation.ts': { lines: 90 },
        'src/lib/{errors,format,images,invite,radar,redirect}.ts': { lines: 80 },
      },
    },
  },
});
