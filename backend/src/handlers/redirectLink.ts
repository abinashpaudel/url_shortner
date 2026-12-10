import type { Handler } from 'hono';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';

/**
 * GET /:code: redirects to the original URL.
 * Uses 302, not 301: browsers cache 301s permanently, so repeat visits would never reach
 * the server and could not be counted (ASSUMPTIONS.md RD1).
 */
export function redirectLinkHandler(linkService: LinkService): Handler<AppEnv, '/:code'> {
  return async (c) => {
    const result = await linkService.resolveLink(c.req.param('code'));

    if (!result.found) {
      if (result.reason === 'EXPIRED') {
        throw new AppError('EXPIRED', 'This link has expired.', 410);
      }
      throw new AppError('NOT_FOUND', 'Short code does not exist.', 404);
    }

    c.header('Cache-Control', 'no-store');
    return c.redirect(result.originalUrl, 302);
  };
}
