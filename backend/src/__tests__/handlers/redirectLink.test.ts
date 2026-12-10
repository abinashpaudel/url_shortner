import { AppError } from '../../types/errors';
import { makeTestApp, mockLinkService, silenceLogs } from '../helpers';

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
});
