import type { RedirectOptions } from './handlers/redirectLink';
import { AnalyticsRepository } from './repositories/AnalyticsRepository';
import { LinkRepository } from './repositories/LinkRepository';
import { AnalyticsService } from './services/AnalyticsService';
import { LinkService } from './services/LinkService';

export interface Services {
  linkService: LinkService;
  analyticsService: AnalyticsService;
  redirectOptions?: RedirectOptions;
}

/**
 * Composition root: builds the real services from environment configuration.
 * BASE_URL is the public origin used to build short URLs (e.g. https://sho.rt).
 */
export function buildServices(env: NodeJS.ProcessEnv = process.env): Services {
  const baseUrl = env.BASE_URL ?? `http://localhost:${env.PORT ?? '3000'}`;
  return {
    linkService: new LinkService(new LinkRepository(), baseUrl),
    analyticsService: new AnalyticsService(new AnalyticsRepository()),
  };
}
