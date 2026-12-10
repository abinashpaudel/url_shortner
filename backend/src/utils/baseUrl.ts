import type { Context } from 'hono';

// A bare host (letters, digits, dots, hyphens) with an optional port. No "/", "@", ":" in the
// host part or scheme can get through, so a path, credentials or scheme cannot be smuggled in.
const HOST_PATTERN = /^[a-z0-9.-]{1,253}(:\d{1,5})?$/i;

/**
 * Works out the public origin that short URLs should use for this request.
 *
 * 1. A configured BASE_URL always wins (local development, or a custom domain later).
 * 2. Otherwise X-Forwarded-Host, which CloudFront sets to the viewer's Host (TASK-024). The
 *    viewer always reaches CloudFront over HTTPS, so the scheme is https.
 * 3. Otherwise the URL the request arrived on (the API Gateway domain when called directly).
 *
 * Deriving the origin per request avoids a deploy-time cycle: the Lambda would need the
 * CloudFront domain, and CloudFront needs the API Gateway domain.
 * A forged X-Forwarded-Host only changes the shortUrl in the forger's own response; nothing
 * derived from it is stored.
 */
export function resolveBaseUrl(c: Context, configured?: string): string {
  if (configured) return configured.replace(/\/+$/, '');

  const forwardedHost = c.req.header('x-forwarded-host')?.trim();
  if (forwardedHost && HOST_PATTERN.test(forwardedHost)) {
    return `https://${forwardedHost.toLowerCase()}`;
  }
  return new URL(c.req.url).origin;
}
