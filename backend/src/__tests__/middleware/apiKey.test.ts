import crypto from 'crypto';
import { makeTestApp, mockAnalyticsService, mockLinkService, silenceLogs } from '../helpers';

const KEY = 'test-api-key-0123456789abcdef';
const TOKEN = '550e8400-e29b-41d4-a716-446655440000';

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

describe('requireApiKey middleware', () => {
  const links = mockLinkService();
  const analytics = mockAnalyticsService();

  beforeEach(() => {
    silenceLogs();
    links.createLink.mockResolvedValue({
      code: 'abc123',
      shortUrl: 'https://sho.rt/abc123',
      originalUrl: 'https://example.com/',
      managementToken: TOKEN,
      createdAt: '2024-12-10T10:00:00.000Z',
    });
    links.deleteLink.mockResolvedValue(undefined);
    links.resolveLink.mockResolvedValue({ found: true, originalUrl: 'https://example.com/' });
    links.getAuthorizedLink.mockResolvedValue({
      code: 'abc123',
      originalUrl: 'https://example.com/',
      createdAt: '2024-12-10T10:00:00.000Z',
      managementTokenHash: 'h'.repeat(64),
      clickCount: 0,
      creatorIpHash: 'c'.repeat(64),
      isCustomAlias: false,
    });
    analytics.getAggregatedAnalytics.mockResolvedValue({
      code: 'abc123',
      originalUrl: 'https://example.com/',
      createdAt: '2024-12-10T10:00:00.000Z',
      totalClicks: 0,
      uniqueVisitors: 0,
      clicksByDay: [],
      topReferrers: [],
      deviceBreakdown: { mobile: 0, desktop: 0, tablet: 0, bot: 0 },
      topCountries: [],
    });
  });

  const protectedApp = makeTestApp(links, analytics, undefined, {
    apiKey: KEY,
    apiKeyRequired: true,
  });

  const protectedRoutes: Array<[string, string, RequestInit]> = [
    [
      'POST /api/links',
      '/api/links',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: 'https://example.com' }),
      },
    ],
    [
      'DELETE /api/links/:code',
      '/api/links/abc123',
      { method: 'DELETE', headers: { 'x-management-token': TOKEN } },
    ],
    [
      'GET /api/links/:code/analytics',
      '/api/links/abc123/analytics',
      { headers: { 'x-management-token': TOKEN } },
    ],
  ];

  function withKey(init: RequestInit, key?: string): RequestInit {
    const headers = new Headers(init.headers);
    if (key !== undefined) headers.set('x-api-key', key);
    return { ...init, headers };
  }

  describe.each(protectedRoutes)('%s', (_name, path, init) => {
    it('returns 403 FORBIDDEN without x-api-key', async () => {
      const res = await protectedApp.request(path, withKey(init));
      expect(res.status).toBe(403);
      expect(((await res.json()) as ErrorBody).error).toBe('FORBIDDEN');
    });

    it('returns 403 with a wrong x-api-key', async () => {
      const res = await protectedApp.request(path, withKey(init, 'wrong-key'));
      expect(res.status).toBe(403);
    });

    it('returns 403 with an empty x-api-key', async () => {
      const res = await protectedApp.request(path, withKey(init, ''));
      expect(res.status).toBe(403);
    });

    it('is allowed with the correct x-api-key', async () => {
      const res = await protectedApp.request(path, withKey(init, KEY));
      expect(res.status).toBeLessThan(300);
    });
  });

  it('rejects before the handler runs (no service call, no body parsing)', async () => {
    await protectedApp.request('/api/links', { method: 'POST', body: '{not json' });
    expect(links.createLink).not.toHaveBeenCalled();
  });

  it('checks the API key before the management token on DELETE', async () => {
    const res = await protectedApp.request('/api/links/abc123', { method: 'DELETE' });
    expect(res.status).toBe(403);
  });

  it('uses the standard error envelope', async () => {
    const res = await protectedApp.request('/api/links/abc123/analytics');
    expect(await res.json()).toEqual({
      error: 'FORBIDDEN',
      message: 'Invalid or missing API key.',
      requestId: res.headers.get('X-Request-ID'),
    });
  });

  it('compares keys in constant time', async () => {
    const spy = jest.spyOn(crypto, 'timingSafeEqual');
    await protectedApp.request('/api/links/abc123/analytics', {
      headers: { 'x-api-key': 'nope', 'x-management-token': TOKEN },
    });
    expect(spy).toHaveBeenCalled();
  });

  it('never logs the presented key', async () => {
    const spy = silenceLogs();
    await protectedApp.request('/api/links/abc123/analytics', {
      headers: { 'x-api-key': 'KEY-SENTINEL' },
    });
    expect(spy.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain('KEY-SENTINEL');
  });

  describe('public routes stay public', () => {
    it('GET /:code redirects without an API key', async () => {
      const res = await protectedApp.request('/abc123');
      expect(res.status).toBe(302);
    });

    it('GET /health works without an API key', async () => {
      const res = await protectedApp.request('/health');
      expect(res.status).toBe(200);
    });
  });

  describe('when no key is configured', () => {
    it('fails closed with an opaque 500 in production', async () => {
      const app = makeTestApp(links, analytics, undefined, { apiKeyRequired: true });
      const res = await app.request('/api/links/abc123/analytics', {
        headers: { 'x-management-token': TOKEN },
      });
      expect(res.status).toBe(500);
      expect(((await res.json()) as ErrorBody).error).toBe('INTERNAL_ERROR');
      expect(analytics.getAggregatedAnalytics).not.toHaveBeenCalled();
    });

    it('logs the misconfiguration as an error in production', async () => {
      const spy = silenceLogs();
      const app = makeTestApp(links, analytics, undefined, { apiKeyRequired: true });
      await app.request('/api/links/abc123/analytics');
      const events = spy.mock.calls.map(
        (c) => (JSON.parse(String(c[0])) as { event: string }).event,
      );
      expect(events).toContain('api_key_not_configured');
    });

    it('keeps redirects working in production even without a key', async () => {
      const app = makeTestApp(links, analytics, undefined, { apiKeyRequired: true });
      expect((await app.request('/abc123')).status).toBe(302);
    });

    it('is skipped outside production, with a one-time warning', async () => {
      const spy = silenceLogs();
      const app = makeTestApp(links, analytics);
      const res = await app.request('/api/links/abc123/analytics', {
        headers: { 'x-management-token': TOKEN },
      });
      expect(res.status).toBe(200);
      const events = spy.mock.calls.map(
        (c) => (JSON.parse(String(c[0])) as { event: string }).event,
      );
      expect(events).toContain('api_key_disabled');
    });

    it('warns only once per process, not on every request', async () => {
      const spy = silenceLogs();
      const app = makeTestApp(links, analytics);
      for (let i = 0; i < 3; i++) {
        await app.request('/api/links/abc123/analytics', {
          headers: { 'x-management-token': TOKEN },
        });
      }
      const warnings = spy.mock.calls.filter((c) => String(c[0]).includes('api_key_disabled'));
      expect(warnings).toHaveLength(1);
    });
  });
});
