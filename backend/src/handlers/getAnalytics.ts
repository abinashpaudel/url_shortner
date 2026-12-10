import type { Handler } from 'hono';
import type { AnalyticsService } from '../services/AnalyticsService';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';

/** GET /api/links/:code/analytics: aggregated click analytics, for the link owner only. */
export function getAnalyticsHandler(
  linkService: LinkService,
  analyticsService: AnalyticsService,
): Handler<AppEnv, '/api/links/:code/analytics'> {
  return async (c) => {
    // Checked before any lookup, consistent with DELETE.
    const token = c.req.header('x-management-token');
    if (!token) {
      throw new AppError('UNAUTHORIZED', 'Invalid or missing token.', 401);
    }

    const code = c.req.param('code');
    const link = await linkService.getAuthorizedLink(code, token);
    const analytics = await analyticsService.getAggregatedAnalytics(code, link);

    // Owner-only data: must not be stored by browsers or shared caches.
    c.header('Cache-Control', 'no-store');
    return c.json(analytics);
  };
}
