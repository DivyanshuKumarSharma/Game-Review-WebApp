/**
 * Only allows redirects back to paths on this site. Rejects absolute URLs and
 * protocol-relative ones like //evil.example or /\evil.example, which browsers
 * treat as another origin.
 */
export function safeNext(next: string | null, fallback = '/') {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.startsWith('/\\')) return fallback;
  return next;
}
