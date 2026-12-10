import { Hono } from 'hono';
import { redirectLinkHandler, type RedirectOptions } from '../handlers/redirectLink';
import type { AnalyticsService } from '../services/AnalyticsService';
import type { LinkService } from '../services/LinkService';
import type { AppEnv } from '../types/hono';

/** Catch-all single-segment route. Register after every fixed route such as /health. */
export function redirectRoutes(
  linkService: LinkService,
  analyticsService: AnalyticsService,
  options: RedirectOptions = {},
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get('/:code', redirectLinkHandler(linkService, analyticsService, options));
  return routes;
}
