import type { AggregatedAnalytics } from '../../types/analytics';
import { AppError } from '../../types/errors';
import type { LinkItem } from '../../types/link';
import { makeTestApp, mockAnalyticsService, mockLinkService, silenceLogs } from '../helpers';

const TOKEN = '550e8400-e29b-41d4-a716-446655440000';

const LINK: LinkItem = {
  code: 'abc123',
  originalUrl: 'https://example.com/target',
  createdAt: '2024-12-01T00:00:00.000Z',
  managementTokenHash: 'h'.repeat(64),
  clickCount: 3,
  creatorIpHash: 'c'.repeat(64),
  isCustomAlias: false,
};

const ANALYTICS: AggregatedAnalytics = {
  code: 'abc123',
  originalUrl: 'https://example.com/target',
  createdAt: '2024-12-01T00:00:00.000Z',
  totalClicks: 3,
  uniqueVisitors: 2,
  clicksByDay: [{ date: '2024-12-10', count: 3 }],
  topReferrers: [{ referrer: 'direct', count: 3 }],
  deviceBreakdown: { mobile: 1, desktop: 2, tablet: 0, bot: 0 },
  topCountries: [{ country: 'US', count: 3 }],
};

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

describe('GET /api/links/:code/analytics', () => {
  const links = mockLinkService();
  const analytics = mockAnalyticsService();
  const app = makeTestApp(links, analytics);

  beforeEach(() => {
    silenceLogs();
    links.getAuthorizedLink.mockResolvedValue(LINK);
    analytics.getAggregatedAnalytics.mockResolvedValue(ANALYTICS);
  });

  async function get(code: string, headers: Record<string, string> = {}): Promise<Response> {
    return app.request(`/api/links/${code}/analytics`, { headers });
  }

  describe('success', () => {
    it('returns 200 with the aggregated analytics', async () => {
      const res = await get('abc123', { 'x-management-token': TOKEN });
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual(ANALYTICS);
    });

    it('includes every field of the dashboard contract', async () => {
      const body = (await (await get('abc123', { 'x-management-token': TOKEN })).json()) as Record<
        string,
        unknown
      >;
      for (const key of [
        'code',
        'originalUrl',
        'createdAt',
        'totalClicks',
        'uniqueVisitors',
        'clicksByDay',
        'topReferrers',
        'deviceBreakdown',
        'topCountries',
      ]) {
        expect(body).toHaveProperty(key);
      }
    });

    it('authorises with the code and the presented token', async () => {
      await get('abc123', { 'x-management-token': TOKEN });
      expect(links.getAuthorizedLink).toHaveBeenCalledWith('abc123', TOKEN);
    });

    it('aggregates for the authorised link', async () => {
      await get('abc123', { 'x-management-token': TOKEN });
      expect(analytics.getAggregatedAnalytics).toHaveBeenCalledWith('abc123', LINK);
    });

    it('is not cacheable', async () => {
      const res = await get('abc123', { 'x-management-token': TOKEN });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('responds with JSON', async () => {
      const res = await get('abc123', { 'x-management-token': TOKEN });
      expect(res.headers.get('Content-Type')).toContain('application/json');
    });
  });

  describe('authentication', () => {
    it('returns 401 when the token header is missing', async () => {
      const res = await get('abc123');
      expect(res.status).toBe(401);
      expect(((await res.json()) as ErrorBody).error).toBe('UNAUTHORIZED');
    });

    it('returns 401 when the token header is empty', async () => {
      expect((await get('abc123', { 'x-management-token': '' })).status).toBe(401);
    });

    it('does not look up the link or read analytics without a token', async () => {
      await get('abc123');
      expect(links.getAuthorizedLink).not.toHaveBeenCalled();
      expect(analytics.getAggregatedAnalytics).not.toHaveBeenCalled();
    });

    it('returns 401 when the token is wrong', async () => {
      links.getAuthorizedLink.mockRejectedValue(new AppError('UNAUTHORIZED', 'Invalid.', 401));
      const res = await get('abc123', { 'x-management-token': 'wrong' });
      expect(res.status).toBe(401);
      expect(analytics.getAggregatedAnalytics).not.toHaveBeenCalled();
    });
  });

  describe('not found', () => {
    it('returns 404 when the code does not exist', async () => {
      links.getAuthorizedLink.mockRejectedValue(new AppError('NOT_FOUND', 'No such code.', 404));
      const res = await get('nope12', { 'x-management-token': TOKEN });
      expect(res.status).toBe(404);
      expect(((await res.json()) as ErrorBody).error).toBe('NOT_FOUND');
    });
  });

  describe('error responses', () => {
    it('include error, message and requestId', async () => {
      const res = await get('abc123');
      expect(await res.json()).toEqual({
        error: 'UNAUTHORIZED',
        message: 'Invalid or missing token.',
        requestId: res.headers.get('X-Request-ID'),
      });
    });

    it('return an opaque 500 when aggregation fails unexpectedly', async () => {
      analytics.getAggregatedAnalytics.mockRejectedValue(new Error('DDB exploded: SECRET'));
      const res = await get('abc123', { 'x-management-token': TOKEN });
      const text = await res.text();
      expect(res.status).toBe(500);
      expect(text).not.toContain('SECRET');
      expect(JSON.parse(text)).toMatchObject({ error: 'INTERNAL_ERROR' });
    });

    it('never echo the token back or write it to the logs', async () => {
      const spy = silenceLogs();
      links.getAuthorizedLink.mockRejectedValue(new AppError('UNAUTHORIZED', 'Invalid.', 401));
      const res = await get('abc123', { 'x-management-token': 'SECRET-TOKEN-VALUE' });
      expect(await res.text()).not.toContain('SECRET-TOKEN-VALUE');
      expect(spy.mock.calls.map((c) => String(c[0])).join('\n')).not.toContain(
        'SECRET-TOKEN-VALUE',
      );
    });
  });

  describe('routing', () => {
    it('is not shadowed by the /:code redirect route', async () => {
      await get('abc123', { 'x-management-token': TOKEN });
      expect(links.resolveLink).not.toHaveBeenCalled();
    });
  });
});
