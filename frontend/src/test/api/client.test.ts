import { ApiError, apiFetch } from '../../api/client';
import { describeError } from '../../api/errorMessages';
import { getAnalytics } from '../../api/analytics';
import { createLink, deleteLink } from '../../api/links';
import { mockFetch } from '../fetchMock';

beforeEach(() => {
  vi.stubEnv('VITE_API_KEY', 'test-key');
  vi.stubEnv('VITE_API_BASE_URL', '');
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('apiFetch', () => {
  it('attaches x-api-key to every request', async () => {
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/health');
    expect(calls[0]?.headers['x-api-key']).toBe('test-key');
  });

  it('omits x-api-key when none is configured', async () => {
    vi.stubEnv('VITE_API_KEY', '');
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/health');
    expect(calls[0]?.headers).not.toHaveProperty('x-api-key');
  });

  it('sends Content-Type: application/json only when there is a body', async () => {
    const { calls } = mockFetch({ status: 200, body: {} }, { status: 200, body: {} });
    await apiFetch('/a', { method: 'POST', body: { x: 1 } });
    await apiFetch('/b');
    expect(calls[0]?.headers['content-type']).toBe('application/json');
    expect(calls[1]?.headers).not.toHaveProperty('content-type');
  });

  it('does not attach x-management-token unless given', async () => {
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/a');
    expect(calls[0]?.headers).not.toHaveProperty('x-management-token');
  });

  it('attaches x-management-token when given, never in the URL', async () => {
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/a', { managementToken: 'tok-123' });
    expect(calls[0]?.headers['x-management-token']).toBe('tok-123');
    expect(calls[0]?.url).not.toContain('tok-123');
  });

  it('returns parsed JSON on success', async () => {
    mockFetch({ status: 200, body: { hello: 'world' } });
    await expect(apiFetch('/a')).resolves.toEqual({ hello: 'world' });
  });

  it('returns undefined for 204 No Content', async () => {
    mockFetch({ status: 204 });
    await expect(apiFetch('/a', { method: 'DELETE' })).resolves.toBeUndefined();
  });

  it('prefixes the configured base URL', async () => {
    vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.com/');
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/api/links');
    expect(calls[0]?.url).toBe('https://api.example.com/api/links');
  });

  it('uses relative URLs when no base URL is set (same-origin production)', async () => {
    const { calls } = mockFetch({ status: 200, body: {} });
    await apiFetch('/api/links');
    expect(calls[0]?.url).toBe('/api/links');
  });

  it('throws ApiError with code, message, status and requestId from the error envelope', async () => {
    mockFetch({
      status: 400,
      body: { error: 'INVALID_URL', message: 'URL scheme must be http or https.', requestId: 'r-1' },
    });
    const err = (await apiFetch('/a').catch((e: unknown) => e)) as ApiError;
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      code: 'INVALID_URL',
      message: 'URL scheme must be http or https.',
      status: 400,
      requestId: 'r-1',
    });
  });

  it('throws ApiError on 5xx', async () => {
    mockFetch({ status: 500, body: { error: 'INTERNAL_ERROR', message: 'x', requestId: 'r' } });
    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'INTERNAL_ERROR', status: 500 });
  });

  it('handles non-envelope errors such as API Gateway\'s {"message":"Not Found"}', async () => {
    mockFetch({ status: 404, body: { message: 'Not Found' } });
    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'HTTP_404', status: 404 });
  });

  it('handles a non-JSON error body', async () => {
    mockFetch({ status: 502, raw: '<html>Bad Gateway</html>' });
    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'HTTP_502', status: 502 });
  });

  it('turns a network failure into NETWORK_ERROR', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiFetch('/a')).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
  });
});

describe('createLink', () => {
  it('POSTs url, customAlias and expiresAt to /api/links and returns the result', async () => {
    const result = {
      code: 'abc123',
      shortUrl: 'https://s.example/abc123',
      originalUrl: 'https://example.com/',
      managementToken: 't',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const { calls } = mockFetch({ status: 201, body: result });
    const input = { url: 'https://example.com', customAlias: 'my-link', expiresAt: '2030-01-01T00:00:00.000Z' };
    await expect(createLink(input)).resolves.toEqual(result);
    expect(calls[0]).toMatchObject({ url: '/api/links', method: 'POST', body: input });
  });

  it('throws ApiError on an error response', async () => {
    mockFetch({ status: 409, body: { error: 'ALIAS_TAKEN', message: 'taken' } });
    await expect(createLink({ url: 'https://example.com' })).rejects.toBeInstanceOf(ApiError);
  });
});

describe('getAnalytics', () => {
  it('GETs /api/links/{code}/analytics with the management token header', async () => {
    const { calls } = mockFetch({ status: 200, body: { totalClicks: 1 } });
    await expect(getAnalytics('abc123', 'tok')).resolves.toEqual({ totalClicks: 1 });
    expect(calls[0]).toMatchObject({ url: '/api/links/abc123/analytics', method: 'GET' });
    expect(calls[0]?.headers['x-management-token']).toBe('tok');
  });

  it('URL-encodes the code', async () => {
    const { calls } = mockFetch({ status: 200, body: {} });
    await getAnalytics('a/b', 'tok');
    expect(calls[0]?.url).toBe('/api/links/a%2Fb/analytics');
  });
});

describe('deleteLink', () => {
  it('DELETEs /api/links/{code} with the token and resolves on 204', async () => {
    const { calls } = mockFetch({ status: 204 });
    await expect(deleteLink('abc123', 'tok')).resolves.toBeUndefined();
    expect(calls[0]).toMatchObject({ url: '/api/links/abc123', method: 'DELETE' });
    expect(calls[0]?.headers['x-management-token']).toBe('tok');
  });
});

describe('describeError', () => {
  it.each([
    ['UNAUTHORIZED', /doesn't match/],
    ['NOT_FOUND', /doesn't exist/],
    ['HTTP_404', /doesn't exist/],
    ['ALIAS_TAKEN', /already taken/],
    ['HTTP_429', /too many requests/i],
    ['FORBIDDEN', /api key/i],
  ])('gives friendly text for %s', (code, pattern) => {
    expect(describeError(new ApiError(code, 'raw', 400))).toMatch(pattern);
  });

  it('shows API validation messages as written', () => {
    expect(describeError(new ApiError('INVALID_URL', 'URL scheme must be http or https.', 400))).toBe(
      'URL scheme must be http or https.',
    );
  });

  it('includes the request ID for server errors', () => {
    expect(describeError(new ApiError('INTERNAL_ERROR', 'x', 500, 'req-42'))).toContain('req-42');
  });

  it('handles errors that are not ApiError', () => {
    expect(describeError(new Error('boom'))).toBe('Something went wrong. Try again.');
  });
});
