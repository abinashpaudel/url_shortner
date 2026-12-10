import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createLinkHandler } from '../handlers/createLink';
import { deleteLinkHandler } from '../handlers/deleteLink';
import { requireApiKey, type ApiKeyOptions } from '../middleware/apiKey';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';

// A valid request is a URL (<= 2048 chars) plus a short alias and a date; 10 KB is generous.
const MAX_BODY_BYTES = 10 * 1024;

export function linksRoutes(
  linkService: LinkService,
  apiKey: ApiKeyOptions,
  baseUrl?: string,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  const apiKeyCheck = requireApiKey(apiKey);

  routes.post(
    '/api/links',
    apiKeyCheck,
    bodyLimit({
      maxSize: MAX_BODY_BYTES,
      onError: () => {
        throw new AppError('PAYLOAD_TOO_LARGE', 'Request body is too large.', 413);
      },
    }),
    createLinkHandler(linkService, baseUrl),
  );

  routes.delete('/api/links/:code', apiKeyCheck, deleteLinkHandler(linkService));

  return routes;
}
