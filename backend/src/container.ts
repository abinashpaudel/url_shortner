import type { RedirectOptions } from './handlers/redirectLink';
import { AnalyticsRepository } from './repositories/AnalyticsRepository';
import { LinkRepository } from './repositories/LinkRepository';
import { AnalyticsService } from './services/AnalyticsService';
import { LinkService } from './services/LinkService';

export interface Services {
  linkService: LinkService;
  analyticsService: AnalyticsService;
  redirectOptions?: RedirectOptions;
  /** Fixed public origin for short URLs. When unset it is derived per request. */
  baseUrl?: string;
  /** Expected x-api-key value for the protected routes. */
  apiKey?: string;
  /** Refuse protected requests when apiKey is missing (true in production). */
  apiKeyRequired?: boolean;
}

/**
 * Composition root: builds the real services from environment configuration.
 *   BASE_URL  optional fixed origin for short URLs; derived per request when unset
 *   API_KEY   expected x-api-key; required when NODE_ENV=production
 */
export function buildServices(env: NodeJS.ProcessEnv = process.env): Services {
  const baseUrl = env.BASE_URL || undefined;
  const apiKey = env.API_KEY || undefined;
  return {
    linkService: new LinkService(
      new LinkRepository(),
      baseUrl ?? `http://localhost:${env.PORT ?? '3000'}`,
    ),
    analyticsService: new AnalyticsService(new AnalyticsRepository()),
    ...(baseUrl && { baseUrl }),
    ...(apiKey && { apiKey }),
    apiKeyRequired: env.NODE_ENV === 'production',
  };
}
