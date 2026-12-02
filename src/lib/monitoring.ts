// Error reporting is optional. Without VITE_SENTRY_DSN, Sentry is never
// downloaded and these functions do nothing (errors go to the console in dev).
// With it, the SDK loads as a separate chunk after the page has rendered, so it
// doesn't slow the first paint.

type SentryModule = typeof import('@sentry/react');

const dsn = import.meta.env.VITE_SENTRY_DSN as string | undefined;
let sentry: SentryModule | null = null;
let pendingUser: string | null = null;

export async function initMonitoring() {
  if (!dsn || sentry) return;
  const module = await import('@sentry/react');
  module.init({
    dsn,
    environment: import.meta.env.MODE,
    release: import.meta.env.VITE_APP_VERSION as string | undefined,
    integrations: [module.browserTracingIntegration()],
    tracesSampleRate: 0.1,
    // Reviews, emails and auth tokens travel in requests: send none of it.
    // Errors are tagged with the user's id only (see setMonitoringUser).
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  });
  sentry = module;
  if (pendingUser) module.setUser({ id: pendingUser });
}

export function setMonitoringUser(userId: string | null) {
  pendingUser = userId;
  sentry?.setUser(userId ? { id: userId } : null);
}

export function reportError(error: unknown, context?: Record<string, unknown>) {
  if (sentry) sentry.captureException(error, context ? { extra: context } : undefined);
  else if (import.meta.env.DEV) console.error(error, context);
}
