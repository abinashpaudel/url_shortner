import type { Context, Handler } from 'hono';
import type { AnalyticsService } from '../services/AnalyticsService';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';
import { getClientIp } from '../utils/clientIp';
import { log } from '../utils/log';

/**
 * Upper bound on how long click tracking may delay a redirect.
 * Warm writes take ~5-10 ms. The first writes in a new Lambda environment measured ~300 ms
 * (SDK credential set-up plus a second TLS connection), which a 200 ms cap cut off: the
 * write was then frozen with the environment and lost if it was not reused. 1000 ms covers
 * the cold path; the cap only bites during a DynamoDB slowdown.
 */
export const DEFAULT_ANALYTICS_TIMEOUT_MS = 1000;

export interface RedirectOptions {
  analyticsTimeoutMs?: number;
}

/**
 * Records the click event and increments the counter, in parallel.
 *
 * The writes are awaited (not fire-and-forget) because Lambda freezes the execution
 * environment as soon as the handler returns: un-awaited writes would be suspended and are
 * lost if that environment is never reused. The wait is capped and every failure is caught,
 * so tracking can never fail or noticeably slow a redirect. See ASSUMPTIONS.md A2.
 */
async function trackClick(
  c: Context<AppEnv>,
  code: string,
  linkService: LinkService,
  analyticsService: AnalyticsService,
  timeoutMs: number,
): Promise<void> {
  const requestId = c.get('requestId');
  const input = {
    code,
    ip: getClientIp(c.req.header('x-forwarded-for')),
    userAgent: c.req.header('user-agent') ?? '',
    referrer: c.req.header('referer') ?? '',
    country: c.req.header('cloudfront-viewer-country') ?? '',
  };

  // Promise.resolve().then(...) also captures a service method that throws synchronously.
  const writes = Promise.allSettled([
    Promise.resolve().then(() => analyticsService.recordClick(input)),
    Promise.resolve().then(() => linkService.incrementClickCount(code)),
  ]);

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<'timeout'>((resolve) => {
    timer = setTimeout(() => resolve('timeout'), timeoutMs);
  });

  const outcome = await Promise.race([writes, timeout]);
  clearTimeout(timer);

  if (outcome === 'timeout') {
    log('warn', { event: 'analytics_timeout', requestId, code, timeoutMs });
    return;
  }
  outcome.forEach((result, index) => {
    if (result.status === 'rejected') {
      const err = result.reason instanceof Error ? result.reason : new Error(String(result.reason));
      log('warn', {
        event: 'analytics_write_failed',
        requestId,
        code,
        write: index === 0 ? 'click_event' : 'click_count',
        errorName: err.name,
        errorMessage: err.message,
      });
    }
  });
}

/**
 * GET /:code: redirects to the original URL and records the click.
 * Uses 302, not 301: browsers cache 301s permanently, so repeat visits would never reach
 * the server and could not be counted (ASSUMPTIONS.md RD1).
 */
export function redirectLinkHandler(
  linkService: LinkService,
  analyticsService: AnalyticsService,
  options: RedirectOptions = {},
): Handler<AppEnv, '/:code'> {
  const timeoutMs = options.analyticsTimeoutMs ?? DEFAULT_ANALYTICS_TIMEOUT_MS;

  return async (c) => {
    const code = c.req.param('code');
    const result = await linkService.resolveLink(code);

    if (!result.found) {
      if (result.reason === 'EXPIRED') {
        throw new AppError('EXPIRED', 'This link has expired.', 410);
      }
      throw new AppError('NOT_FOUND', 'Short code does not exist.', 404);
    }

    await trackClick(c, code, linkService, analyticsService, timeoutMs);

    c.header('Cache-Control', 'no-store');
    return c.redirect(result.originalUrl, 302);
  };
}
