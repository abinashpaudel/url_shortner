import type { Handler } from 'hono';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';

/** DELETE /api/links/:code: deletes a link when the management token matches. */
export function deleteLinkHandler(linkService: LinkService): Handler<AppEnv, '/api/links/:code'> {
  return async (c) => {
    // Checked before any lookup so a missing credential never reveals whether a code exists.
    const token = c.req.header('x-management-token');
    if (!token) {
      throw new AppError('UNAUTHORIZED', 'Invalid or missing token.', 401);
    }

    await linkService.deleteLink(c.req.param('code'), token);
    return c.body(null, 204);
  };
}
