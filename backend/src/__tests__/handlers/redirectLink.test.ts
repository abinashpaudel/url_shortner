import { AppError } from '../../types/errors';
import { makeTestApp, mockAnalyticsService, mockLinkService, silenceLogs } from '../helpers';

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

describe('GET /:code', () => {
  const service = mockLinkService();
  const app = makeTestApp(service);

  beforeEach(() => {
    silenceLogs();
    service.resolveLink.mockResolvedValue({
      found: true,
      originalUrl: 'https://example.com/target',
    });
  });

  describe('redirect', () => {
    it('returns 302 for a found link', async () => {
      const res = await app.request('/abc123');
      expect(res.status).toBe(302);
    });

    it('is a 302, never a 301 (301 would be cached and bypass click counting)', async () => {
      const res = await app.request('/abc123');
      expect(res.status).not.toBe(301);
      expect(res.status).toBe(302);
    });

    it('sets Location to the original URL', async () => {
      const res = await app.request('/abc123');
      expect(res.headers.get('Location')).toBe('https://example.com/target');
    });

    it('sets Cache-Control: no-store', async () => {
      const res = await app.request('/abc123');
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('preserves query strings exactly', async () => {
      service.resolveLink.mockResolvedValue({
        found: true,
        originalUrl: 'https://example.com/p?a=1&b=two%20words&c=',
      });
      const res = await app.request('/abc123');
      expect(res.headers.get('Location')).toBe('https://example.com/p?a=1&b=two%20words&c=');
    });

    it('preserves URL fragments exactly', async () => {
      service.resolveLink.mockResolvedValue({
        found: true,
        originalUrl: 'https://example.com/page#section-2',
      });
      const res = await app.request('/abc123');
      expect(res.headers.get('Location')).toBe('https://example.com/page#section-2');
    });

    it('has an empty body', async () => {
      const res = await app.request('/abc123');
      expect(await res.text()).toBe('');
    });

    it('includes an X-Request-ID header', async () => {
      const res = await app.request('/abc123');
      expect(res.headers.get('X-Request-ID')).toBeTruthy();
    });
  });

  describe('code extraction', () => {
    it('passes the path parameter to LinkService.resolveLink', async () => {
      await app.request('/abc123');
      expect(service.resolveLink).toHaveBeenCalledWith('abc123');
    });

    it('handles codes with hyphens and underscores (custom aliases)', async () => {
      await app.request('/my-custom_alias');
      expect(service.resolveLink).toHaveBeenCalledWith('my-custom_alias');
    });

    it('preserves case', async () => {
      await app.request('/AbC123');
      expect(service.resolveLink).toHaveBeenCalledWith('AbC123');
    });
  });

  describe('not found', () => {
    beforeEach(() => {
      service.resolveLink.mockResolvedValue({ found: false, reason: 'NOT_FOUND' });
    });

    it('returns 404', async () => {
      const res = await app.request('/nope12');
      expect(res.status).toBe(404);
    });

    it('returns the JSON error envelope', async () => {
      const res = await app.request('/nope12');
      expect(res.headers.get('Content-Type')).toContain('application/json');
      const body = (await res.json()) as ErrorBody;
      expect(body.error).toBe('NOT_FOUND');
      expect(body.message.length).toBeGreaterThan(0);
      expect(body.requestId).toBe(res.headers.get('X-Request-ID'));
    });

    it('has no Location header', async () => {
      const res = await app.request('/nope12');
      expect(res.headers.get('Location')).toBeNull();
    });
  });

  describe('expired', () => {
    beforeEach(() => {
      service.resolveLink.mockResolvedValue({ found: false, reason: 'EXPIRED' });
    });

    it('returns 410 Gone', async () => {
      const res = await app.request('/old123');
      expect(res.status).toBe(410);
    });

    it('returns the JSON error envelope with code EXPIRED', async () => {
      const res = await app.request('/old123');
      const body = (await res.json()) as ErrorBody;
      expect(body.error).toBe('EXPIRED');
      expect(body.requestId).toBe(res.headers.get('X-Request-ID'));
    });

    it('has no Location header', async () => {
      const res = await app.request('/old123');
      expect(res.headers.get('Location')).toBeNull();
    });
  });

  describe('errors', () => {
    it('returns an opaque 500 with no stack trace for unexpected errors', async () => {
      service.resolveLink.mockRejectedValue(new Error('DDB exploded: SECRET-DETAIL'));
      const res = await app.request('/abc123');
      const text = await res.text();
      expect(res.status).toBe(500);
      expect(text).not.toContain('SECRET-DETAIL');
      expect(text).not.toMatch(/\bat\s/);
      expect(JSON.parse(text)).toMatchObject({ error: 'INTERNAL_ERROR' });
    });

    it('maps an AppError thrown by the service through the error handler', async () => {
      service.resolveLink.mockRejectedValue(new AppError('NOT_FOUND', 'custom', 404));
      const res = await app.request('/abc123');
      expect(res.status).toBe(404);
    });
  });

  describe('route precedence', () => {
    it('does not let /:code shadow /health', async () => {
      const res = await app.request('/health');
      expect(res.status).toBe(200);
      expect(service.resolveLink).not.toHaveBeenCalled();
    });
  });

  // ---------------------------------------------------------------------------------------
  // TASK-014: analytics integration
  // ---------------------------------------------------------------------------------------
  describe('analytics integration (TASK-014)', () => {
    const analytics = mockAnalyticsService();
    const links = mockLinkService();
    const tracked = makeTestApp(links, analytics, { analyticsTimeoutMs: 50 });

    const headers = {
      'X-Forwarded-For': '203.0.113.9, 10.0.0.1',
      'User-Agent': 'Mozilla/5.0 (iPhone)',
      Referer: 'https://twitter.com/x',
      'CloudFront-Viewer-Country': 'US',
    };

    beforeEach(() => {
      links.resolveLink.mockResolvedValue({ found: true, originalUrl: 'https://example.com/t' });
      links.incrementClickCount.mockResolvedValue(undefined);
      analytics.recordClick.mockResolvedValue(undefined);
    });

    function logEvents(spy: jest.SpyInstance): Array<Record<string, unknown>> {
      return spy.mock.calls.map((c) => JSON.parse(String(c[0])) as Record<string, unknown>);
    }

    it('records a click on a successful redirect', async () => {
      await tracked.request('/abc123', { headers });
      expect(analytics.recordClick).toHaveBeenCalledTimes(1);
    });

    it('passes code, first X-Forwarded-For IP, User-Agent, Referer and country', async () => {
      await tracked.request('/abc123', { headers });
      expect(analytics.recordClick).toHaveBeenCalledWith({
        code: 'abc123',
        ip: '203.0.113.9',
        userAgent: 'Mozilla/5.0 (iPhone)',
        referrer: 'https://twitter.com/x',
        country: 'US',
      });
    });

    it('uses the CloudFront viewer IP rather than the client-supplied X-Forwarded-For', async () => {
      await tracked.request('/abc123', {
        headers: { ...headers, 'CloudFront-Viewer-Address': '198.51.100.99:51000' },
      });
      expect(analytics.recordClick).toHaveBeenCalledWith(
        expect.objectContaining({ ip: '198.51.100.99' }),
      );
    });

    it('passes empty strings when the optional headers are absent', async () => {
      await tracked.request('/abc123');
      expect(analytics.recordClick).toHaveBeenCalledWith({
        code: 'abc123',
        ip: 'unknown',
        userAgent: '',
        referrer: '',
        country: '',
      });
    });

    it('increments the click count for the resolved code', async () => {
      await tracked.request('/abc123', { headers });
      expect(links.incrementClickCount).toHaveBeenCalledWith('abc123');
    });

    it('waits for the writes so Lambda cannot freeze them mid-flight', async () => {
      let finished = false;
      analytics.recordClick.mockImplementation(async () => {
        await new Promise((r) => setTimeout(r, 10));
        finished = true;
      });
      await tracked.request('/abc123', { headers });
      expect(finished).toBe(true);
    });

    it('runs both writes in parallel, not one after the other', async () => {
      const started: string[] = [];
      let releaseEvent: () => void = () => undefined;
      analytics.recordClick.mockImplementation(async () => {
        started.push('event');
        await new Promise<void>((r) => (releaseEvent = r));
      });
      links.incrementClickCount.mockImplementation(async () => {
        started.push('count');
      });
      const pending = tracked.request('/abc123', { headers });
      await new Promise((r) => setTimeout(r, 5));
      expect(started.sort()).toEqual(['count', 'event']);
      releaseEvent();
      await pending;
    });

    it('still returns 302 when recordClick rejects', async () => {
      analytics.recordClick.mockRejectedValue(new Error('DDB down'));
      const res = await tracked.request('/abc123', { headers });
      expect(res.status).toBe(302);
      expect(res.headers.get('Location')).toBe('https://example.com/t');
    });

    it('still returns 302 when incrementClickCount rejects', async () => {
      links.incrementClickCount.mockRejectedValue(new Error('DDB down'));
      const res = await tracked.request('/abc123', { headers });
      expect(res.status).toBe(302);
    });

    it('still returns 302 when both writes fail', async () => {
      analytics.recordClick.mockRejectedValue(new Error('a'));
      links.incrementClickCount.mockRejectedValue(new Error('b'));
      expect((await tracked.request('/abc123', { headers })).status).toBe(302);
    });

    it('still returns 302 when a service method throws synchronously', async () => {
      analytics.recordClick.mockImplementation(() => {
        throw new Error('sync throw');
      });
      expect((await tracked.request('/abc123', { headers })).status).toBe(302);
    });

    it('returns 302 within the timeout when a write hangs', async () => {
      analytics.recordClick.mockImplementation(() => new Promise(() => undefined));
      const start = Date.now();
      const res = await tracked.request('/abc123', { headers });
      const elapsed = Date.now() - start;
      expect(res.status).toBe(302);
      expect(elapsed).toBeLessThan(500);
    });

    it('logs a warning naming the failed write, without the error reaching the client', async () => {
      const spy = silenceLogs();
      analytics.recordClick.mockRejectedValue(new Error('DDB down: SECRET'));
      const res = await tracked.request('/abc123', { headers });
      const warning = logEvents(spy).find((l) => l.event === 'analytics_write_failed');
      expect(warning).toMatchObject({ level: 'warn', code: 'abc123', write: 'click_event' });
      expect(warning?.requestId).toBe(res.headers.get('X-Request-ID'));
      expect(await res.text()).not.toContain('SECRET');
    });

    it('names click_count when the counter write fails', async () => {
      const spy = silenceLogs();
      links.incrementClickCount.mockRejectedValue(new Error('x'));
      await tracked.request('/abc123', { headers });
      expect(logEvents(spy).find((l) => l.event === 'analytics_write_failed')).toMatchObject({
        write: 'click_count',
      });
    });

    it('logs a timeout warning when the writes take too long', async () => {
      const spy = silenceLogs();
      analytics.recordClick.mockImplementation(() => new Promise(() => undefined));
      await tracked.request('/abc123', { headers });
      expect(logEvents(spy).find((l) => l.event === 'analytics_timeout')).toMatchObject({
        level: 'warn',
        timeoutMs: 50,
      });
    });

    it('logs nothing extra when tracking succeeds', async () => {
      const spy = silenceLogs();
      await tracked.request('/abc123', { headers });
      expect(logEvents(spy).map((l) => l.event)).toEqual(['request', 'response']);
    });

    it('does not record a click when the code is NOT_FOUND', async () => {
      links.resolveLink.mockResolvedValue({ found: false, reason: 'NOT_FOUND' });
      await tracked.request('/abc123', { headers });
      expect(analytics.recordClick).not.toHaveBeenCalled();
      expect(links.incrementClickCount).not.toHaveBeenCalled();
    });

    it('does not record a click when the code is EXPIRED', async () => {
      links.resolveLink.mockResolvedValue({ found: false, reason: 'EXPIRED' });
      await tracked.request('/abc123', { headers });
      expect(analytics.recordClick).not.toHaveBeenCalled();
      expect(links.incrementClickCount).not.toHaveBeenCalled();
    });

    it('does not record a click when resolving the link fails', async () => {
      links.resolveLink.mockRejectedValue(new Error('boom'));
      const res = await tracked.request('/abc123', { headers });
      expect(res.status).toBe(500);
      expect(analytics.recordClick).not.toHaveBeenCalled();
    });

    it('uses a 1000 ms timeout by default (covers cold-start writes)', async () => {
      const { DEFAULT_ANALYTICS_TIMEOUT_MS } = await import('../../handlers/redirectLink');
      expect(DEFAULT_ANALYTICS_TIMEOUT_MS).toBe(1000);
    });
  });
});
