import { Hono } from 'hono';
import { createApp } from '../app';
import type { Services } from '../container';
import type { RedirectOptions } from '../handlers/redirectLink';
import type { AnalyticsService } from '../services/AnalyticsService';
import type { LinkService } from '../services/LinkService';
import type { AppEnv } from '../types/hono';

/** A LinkService whose methods are jest mocks. Configure per test. */
export function mockLinkService(): jest.Mocked<LinkService> {
  return {
    createLink: jest.fn(),
    resolveLink: jest.fn(),
    deleteLink: jest.fn(),
    incrementClickCount: jest.fn().mockResolvedValue(undefined),
    getAuthorizedLink: jest.fn(),
  } as unknown as jest.Mocked<LinkService>;
}

/** An AnalyticsService whose methods are jest mocks that succeed by default. */
export function mockAnalyticsService(): jest.Mocked<AnalyticsService> {
  return {
    recordClick: jest.fn().mockResolvedValue(undefined),
    getAggregatedAnalytics: jest.fn(),
  } as unknown as jest.Mocked<AnalyticsService>;
}

/** The real app wired to the given (mock) services. */
export function makeTestApp(
  linkService: LinkService,
  analyticsService: AnalyticsService = mockAnalyticsService(),
  redirectOptions?: RedirectOptions,
  extra: Partial<Pick<Services, 'baseUrl' | 'apiKey' | 'apiKeyRequired'>> = {},
): Hono<AppEnv> {
  return createApp({
    linkService,
    analyticsService,
    ...(redirectOptions && { redirectOptions }),
    ...extra,
  });
}

export function silenceLogs(): jest.SpyInstance {
  return jest.spyOn(console, 'log').mockImplementation(() => undefined);
}
