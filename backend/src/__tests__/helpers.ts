import { Hono } from 'hono';
import { createApp } from '../app';
import type { LinkService } from '../services/LinkService';
import type { AppEnv } from '../types/hono';

/** A LinkService whose methods are jest mocks. Configure per test. */
export function mockLinkService(): jest.Mocked<LinkService> {
  return {
    createLink: jest.fn(),
    resolveLink: jest.fn(),
    deleteLink: jest.fn(),
  } as unknown as jest.Mocked<LinkService>;
}

/** The real app wired to the given (mock) service. */
export function makeTestApp(linkService: LinkService): Hono<AppEnv> {
  return createApp({ linkService });
}

export function silenceLogs(): jest.SpyInstance {
  return jest.spyOn(console, 'log').mockImplementation(() => undefined);
}
