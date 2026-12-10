import { Hono } from 'hono';
import { redirectLinkHandler } from '../handlers/redirectLink';
import type { LinkService } from '../services/LinkService';
import type { AppEnv } from '../types/hono';

/** Catch-all single-segment route. Register after every fixed route such as /health. */
export function redirectRoutes(linkService: LinkService): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/:code', redirectLinkHandler(linkService));
  return routes;
}
