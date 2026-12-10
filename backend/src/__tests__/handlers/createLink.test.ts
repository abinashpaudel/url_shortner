import { AppError } from '../../types/errors';
import type { CreateLinkResult } from '../../types/link';
import { makeTestApp, mockLinkService, silenceLogs } from '../helpers';

const RESULT: CreateLinkResult = {
  code: 'abc123',
  shortUrl: 'https://sho.rt/abc123',
  originalUrl: 'https://example.com/long',
  managementToken: '550e8400-e29b-41d4-a716-446655440000',
  createdAt: '2024-12-10T10:00:00.000Z',
};

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

describe('POST /api/links', () => {
  const service = mockLinkService();
  const app = makeTestApp(service);

  beforeEach(() => {
    silenceLogs();
    service.createLink.mockResolvedValue(RESULT);
  });

  async function post(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
    return app.request('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
  }

  describe('success', () => {
    it('returns 201 with the link, including the management token', async () => {
      const res = await post({ url: 'https://example.com/long' });
      expect(res.status).toBe(201);
      expect(await res.json()).toEqual(RESULT);
    });

    it('response includes code, shortUrl, originalUrl, managementToken and createdAt', async () => {
      const body = (await (await post({ url: 'https://example.com/long' })).json()) as Record<
        string,
        unknown
      >;
      for (const key of ['code', 'shortUrl', 'originalUrl', 'managementToken', 'createdAt']) {
        expect(body).toHaveProperty(key);
      }
    });

    it('responds with Content-Type application/json', async () => {
      const res = await post({ url: 'https://example.com/long' });
      expect(res.headers.get('Content-Type')).toContain('application/json');
    });

    it('marks the response as non-cacheable because it carries the token', async () => {
      const res = await post({ url: 'https://example.com/long' });
      expect(res.headers.get('Cache-Control')).toBe('no-store');
    });

    it('passes url, customAlias and expiresAt from the body to the service', async () => {
      await post({
        url: 'https://example.com/long',
        customAlias: 'my-link',
        expiresAt: '2030-01-01T00:00:00Z',
      });
      expect(service.createLink).toHaveBeenCalledWith(
        {
          url: 'https://example.com/long',
          customAlias: 'my-link',
          expiresAt: '2030-01-01T00:00:00Z',
          creatorIp: 'unknown',
        },
        'http://localhost',
      );
    });

    it('omits optional fields that were not provided', async () => {
      await post({ url: 'https://example.com/long' });
      const input = service.createLink.mock.calls[0]?.[0];
      expect(input).not.toHaveProperty('customAlias');
      expect(input).not.toHaveProperty('expiresAt');
    });

    it('treats JSON null optional fields as not provided', async () => {
      await post({ url: 'https://example.com/long', customAlias: null, expiresAt: null });
      const input = service.createLink.mock.calls[0]?.[0];
      expect(input).not.toHaveProperty('customAlias');
      expect(input).not.toHaveProperty('expiresAt');
    });
  });

  describe('base URL for the short link', () => {
    it('uses the origin the request arrived on by default', async () => {
      await post({ url: 'https://example.com' });
      expect(service.createLink.mock.calls[0]?.[1]).toBe('http://localhost');
    });

    it('uses X-Forwarded-Host (set by CloudFront) over https', async () => {
      await post({ url: 'https://example.com' }, { 'X-Forwarded-Host': 'd123.cloudfront.net' });
      expect(service.createLink.mock.calls[0]?.[1]).toBe('https://d123.cloudfront.net');
    });

    it('prefers a configured base URL over any header', async () => {
      const configured = makeTestApp(service, undefined, undefined, { baseUrl: 'https://sho.rt' });
      await configured.request('/api/links', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'evil.example' },
        body: JSON.stringify({ url: 'https://example.com' }),
      });
      expect(service.createLink.mock.calls[0]?.[1]).toBe('https://sho.rt');
    });
  });

  describe('client IP', () => {
    it('uses the first X-Forwarded-For address as creatorIp', async () => {
      await post({ url: 'https://example.com' }, { 'X-Forwarded-For': '203.0.113.7, 10.0.0.1' });
      expect(service.createLink).toHaveBeenCalledWith(
        expect.objectContaining({ creatorIp: '203.0.113.7' }),
        expect.any(String),
      );
    });

    it('falls back gracefully when X-Forwarded-For is missing', async () => {
      const res = await post({ url: 'https://example.com' });
      expect(res.status).toBe(201);
      expect(service.createLink).toHaveBeenCalledWith(
        expect.objectContaining({ creatorIp: 'unknown' }),
        expect.any(String),
      );
    });
  });

  describe('request parsing', () => {
    it('returns 400 INVALID_URL when url is missing', async () => {
      const res = await post({ customAlias: 'abc' });
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_URL');
      expect(service.createLink).not.toHaveBeenCalled();
    });

    it('returns 400 INVALID_URL when url is not a string', async () => {
      const res = await post({ url: 12345 });
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_URL');
    });

    it('returns 400 INVALID_REQUEST when the body is not valid JSON', async () => {
      const res = await post('{not json');
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_REQUEST');
    });

    it('returns 400 INVALID_REQUEST when the body is empty', async () => {
      const res = await post('');
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_REQUEST');
    });

    it.each([['null'], ['[]'], ['"a string"'], ['42']])(
      'returns 400 INVALID_REQUEST when the JSON body is %s, not an object',
      async (raw) => {
        const res = await post(raw);
        expect(res.status).toBe(400);
        expect(((await res.json()) as ErrorBody).error).toBe('INVALID_REQUEST');
      },
    );

    it('returns 400 INVALID_ALIAS when customAlias is not a string', async () => {
      const res = await post({ url: 'https://example.com', customAlias: 5 });
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_ALIAS');
    });

    it('returns 400 INVALID_EXPIRY when expiresAt is not a string', async () => {
      const res = await post({ url: 'https://example.com', expiresAt: 1893456000 });
      expect(res.status).toBe(400);
      expect(((await res.json()) as ErrorBody).error).toBe('INVALID_EXPIRY');
    });

    it('returns 413 PAYLOAD_TOO_LARGE for a body over 10 KB', async () => {
      const res = await post({ url: 'https://example.com/' + 'a'.repeat(11 * 1024) });
      expect(res.status).toBe(413);
      expect(((await res.json()) as ErrorBody).error).toBe('PAYLOAD_TOO_LARGE');
      expect(service.createLink).not.toHaveBeenCalled();
    });
  });

  describe('service errors map to HTTP statuses', () => {
    it.each([
      ['INVALID_URL', 400],
      ['INVALID_ALIAS', 400],
      ['ALIAS_RESERVED', 400],
      ['EXPIRY_IN_PAST', 422],
      ['ALIAS_TAKEN', 409],
      ['CODE_COLLISION', 409],
    ] as const)('%s -> %i', async (code, status) => {
      service.createLink.mockRejectedValue(new AppError(code, 'msg', status));
      const res = await post({ url: 'https://example.com' });
      expect(res.status).toBe(status);
      expect(((await res.json()) as ErrorBody).error).toBe(code);
    });

    it('includes error, message and requestId in every error body', async () => {
      service.createLink.mockRejectedValue(new AppError('ALIAS_TAKEN', 'taken', 409));
      const res = await post({ url: 'https://example.com' });
      expect(await res.json()).toEqual({
        error: 'ALIAS_TAKEN',
        message: 'taken',
        requestId: res.headers.get('X-Request-ID'),
      });
    });

    it('returns an opaque 500 with no stack trace for unexpected errors', async () => {
      service.createLink.mockRejectedValue(new Error('DDB exploded: SECRET-DETAIL'));
      const res = await post({ url: 'https://example.com' });
      const text = await res.text();
      expect(res.status).toBe(500);
      expect(text).not.toContain('SECRET-DETAIL');
      expect(text).not.toMatch(/\bat\s/);
      expect(JSON.parse(text)).toMatchObject({ error: 'INTERNAL_ERROR' });
    });
  });
});
