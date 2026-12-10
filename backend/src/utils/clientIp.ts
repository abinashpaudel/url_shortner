/**
 * Returns the first address in an X-Forwarded-For header value, or "unknown" if absent.
 * The result is used for logging and is hashed before it is stored.
 */
export function getClientIp(forwardedFor: string | undefined): string {
  const first = forwardedFor?.split(',')[0]?.trim();
  return first ? first : 'unknown';
}
