import { Hono } from 'hono';
import type { Services } from './container';
import { errorHandler, notFoundHandler } from './middleware/errorHandler';
import { logger } from './middleware/logger';
import { requestId } from './middleware/requestId';
import { analyticsRoutes } from './routes/analytics';
import health from './routes/health';
import { linksRoutes } from './routes/links';
import { redirectRoutes } from './routes/redirect';
import type { AppEnv } from './types/hono';

export function createApp(services: Services): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  // Order matters: requestId must run first so the logger and error handler can use the ID.
  app.use('*', requestId);
  app.use('*', logger);

  app.route('/', health);
  const apiKey = {
    required: services.apiKeyRequired ?? false,
    ...(services.apiKey && { apiKey: services.apiKey }),
  };
  app.route('/', linksRoutes(services.linkService, apiKey, services.baseUrl));
  app.route('/', analyticsRoutes(services.linkService, services.analyticsService, apiKey));
  // Must stay last: '/:code' would otherwise shadow fixed single-segment routes.
  app.route(
    '/',
    redirectRoutes(services.linkService, services.analyticsService, services.redirectOptions),
  );

  app.onError(errorHandler);
  app.notFound(notFoundHandler);

  return app;
}
