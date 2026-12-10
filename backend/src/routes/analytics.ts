import { Hono } from 'hono';
import { getAnalyticsHandler } from '../handlers/getAnalytics';
import { requireApiKey, type ApiKeyOptions } from '../middleware/apiKey';
import type { AnalyticsService } from '../services/AnalyticsService';
import type { LinkService } from '../services/LinkService';
import type { AppEnv } from '../types/hono';

export function analyticsRoutes(
  linkService: LinkService,
  analyticsService: AnalyticsService,
  apiKey: ApiKeyOptions,
): Hono<AppEnv> {
  const routes = new Hono<AppEnv>();
  routes.get(
    '/api/links/:code/analytics',
    requireApiKey(apiKey),
    getAnalyticsHandler(linkService, analyticsService),
  );
  return routes;
}
