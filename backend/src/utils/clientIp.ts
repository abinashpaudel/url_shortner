import type { Context } from 'hono';

/**
 * Returns the first address in an X-Forwarded-For header value, or "unknown" if absent.
 * The first entry is whatever the client claims, so prefer clientIpFromRequest().
 */
export function getClientIp(forwardedFor: string | undefined): string {
  const first = forwardedFor?.split(',')[0]?.trim();
  return first ? first : 'unknown';
}

/**
 * Parses CloudFront-Viewer-Address ("198.51.100.10:46532" or "2001:db8::1:46532"):
 * the IP of the connection to CloudFront, followed by the port after the last colon.
 */
export function parseViewerAddress(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const lastColon = trimmed.lastIndexOf(':');
  if (lastColon <= 0) return undefined;
  const ip = trimmed.slice(0, lastColon);
  return /^[0-9a-fA-F.:]+$/.test(ip) ? ip : undefined;
}

/**
 * Best available client IP for logging, analytics and abuse tracking.
 * Behind CloudFront, CloudFront-Viewer-Address is the real TCP peer and cannot be forged
 * through CloudFront. Direct calls to the execute-api URL fall back to X-Forwarded-For,
 * which a caller can set (ASSUMPTIONS.md DI2).
 */
export function clientIpFromRequest(c: Context): string {
  return (
    parseViewerAddress(c.req.header('cloudfront-viewer-address')) ??
    getClientIp(c.req.header('x-forwarded-for'))
  );
}
