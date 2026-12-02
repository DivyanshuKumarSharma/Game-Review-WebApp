// Turns Supabase and Postgres errors into messages a player can act on.

interface MaybePostgrestError {
  code?: string;
  message?: string;
  status?: number;
}

const BY_CODE: Record<string, string> = {
  PT429: "You're going a bit fast. Try again in a few minutes.",
  '23505': "You've already done that. Edit the existing one instead.",
  '42501': "You don't have permission to do that.",
  '23514': "Some of those values aren't allowed. Check the form and try again.",
  '23503': 'That item no longer exists.',
  PGRST116: 'Not found.',
};

export function friendlyError(error: unknown, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  const e = error as MaybePostgrestError;

  // Errors raised on purpose in our SQL functions carry PTxxx codes and
  // messages written for players, so show those as they are.
  if (e.code?.startsWith('PT') && e.code !== 'PT429' && e.message) return e.message;
  if (e.code && BY_CODE[e.code]) return BY_CODE[e.code];
  if (e.message?.includes('row-level security')) return BY_CODE['42501'];
  if (e.message === 'Failed to fetch') return "Can't reach the server. Check your connection.";
  if (e.message && e.message.length < 140) return e.message;
  return fallback;
}

export function isRateLimited(error: unknown) {
  return (error as MaybePostgrestError | undefined)?.code === 'PT429';
}
