import { readFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

interface VercelConfig {
  headers: { source: string; headers: { key: string; value: string }[] }[];
}

/**
 * The security headers live in vercel.json, which production uses. `vite
 * preview` serves the same headers, so E2E tests and the ZAP scan check what
 * production actually sends. Locally the backend may be the fake Supabase on
 * http://127.0.0.1, so its origin is added to connect-src and the
 * https-only directives are dropped.
 */
function previewHeaders(supabaseUrl: string | undefined) {
  const config = JSON.parse(readFileSync(new URL('./vercel.json', import.meta.url), 'utf8')) as VercelConfig;
  const site = config.headers.find((h) => h.source === '/(.*)');
  const headers = Object.fromEntries((site?.headers ?? []).map((h) => [h.key, h.value]));

  const csp = headers['Content-Security-Policy'];
  if (csp && supabaseUrl && !supabaseUrl.includes('.supabase.co')) {
    const origin = new URL(supabaseUrl).origin;
    headers['Content-Security-Policy'] = csp
      .replace('connect-src', `connect-src ${origin} ${origin.replace(/^http/, 'ws')}`)
      .replace(/;\s*upgrade-insecure-requests/, '');
    delete headers['Strict-Transport-Security'];
  }
  return headers;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_');
  return {
    plugins: [react()],
    preview: {
      headers: previewHeaders(process.env.VITE_SUPABASE_URL ?? env.VITE_SUPABASE_URL),
    },
  };
});
