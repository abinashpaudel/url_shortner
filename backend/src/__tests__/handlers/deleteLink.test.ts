import { AppError } from '../../types/errors';
import { makeTestApp, mockLinkService, silenceLogs } from '../helpers';

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

const TOKEN = '550e8400-e29b-41d4-a716-446655440000';

describe('DELETE /api/links/:code', () => {
  const service = mockLinkService();
  const app = makeTestApp(service);

  beforeEach(() => {
    silenceLogs();
    service.deleteLink.mockResolvedValue(undefined);
  });

  async function del(code: string, headers: Record<string, string> = {}): Promise<Response> {
    return app.request(`/api/links/${code}`, { method: 'DELETE', headers });
  }

  describe('success', () => {
    it('returns 204 when the service deletes the link', async () => {
      const res = await del('abc123', { 'x-management-token': TOKEN });
      expect(res.status).toBe(204);
    });

    it('has an empty body', async () => {
      const res = await del('abc123', { 'x-management-token': TOKEN });
      expect(await res.text()).toBe('');
    });

    it('calls LinkService.deleteLink with the code and token', async () => {
      await del('abc123', { 'x-management-token': TOKEN });
      expect(service.deleteLink).toHaveBeenCalledWith('abc123', TOKEN);
    });

    it('handles custom aliases with hyphens and underscores', async () => {
      await del('my-custom_alias', { 'x-management-token': TOKEN });
      expect(service.deleteLink).toHaveBeenCalledWith('my-custom_alias', TOKEN);
    });
  });

  describe('authentication', () => {
    it('returns 401 when the x-management-token header is missing', async () => {
      const res = await del('abc123');
      expect(res.status).toBe(401);
      expect(((await res.json()) as ErrorBody).error).toBe('UNAUTHORIZED');
    });

    it('returns 401 when the x-management-token header is empty', async () => {
      const res = await del('abc123', { 'x-management-token': '' });
      expect(res.status).toBe(401);
    });

    it('does not call the service when the token is missing', async () => {
      await del('abc123');
      expect(service.deleteLink).not.toHaveBeenCalled();
    });

    it('returns 401 when the service reports a wrong token', async () => {
      service.deleteLink.mockRejectedValue(new AppError('UNAUTHORIZED', 'Invalid token.', 401));
      const res = await del('abc123', { 'x-management-token': 'wrong' });
      expect(res.status).toBe(401);
      expect(((await res.json()) as ErrorBody).error).toBe('UNAUTHORIZED');
    });
  });

  describe('not found', () => {
    it('returns 404 when the service reports an unknown code', async () => {
      service.deleteLink.mockRejectedValue(new AppError('NOT_FOUND', 'No such code.', 404));
      const res = await del('nope12', { 'x-management-token': TOKEN });
      expect(res.status).toBe(404);
      expect(((await res.json()) as ErrorBody).error).toBe('NOT_FOUND');
    });
  });

  describe('error responses', () => {
    it('include error, message and requestId', async () => {
      const res = await del('abc123');
      expect(await res.json()).toEqual({
        error: 'UNAUTHORIZED',
        message: 'Invalid or missing token.',
        requestId: res.headers.get('X-Request-ID'),
      });
    });

    it('return an opaque 500 with no internal details for unexpected errors', async () => {
      service.deleteLink.mockRejectedValue(new Error('DDB exploded: SECRET-DETAIL'));
      const res = await del('abc123', { 'x-management-token': TOKEN });
      const text = await res.text();
      expect(res.status).toBe(500);
      expect(text).not.toContain('SECRET-DETAIL');
      expect(text).not.toMatch(/\bat\s/);
      expect(JSON.parse(text)).toMatchObject({ error: 'INTERNAL_ERROR' });
    });

    it('never echo the presented token back or write it to the logs', async () => {
      const logSpy = silenceLogs();
      service.deleteLink.mockRejectedValue(new AppError('UNAUTHORIZED', 'Invalid token.', 401));
      const res = await del('abc123', { 'x-management-token': 'SECRET-TOKEN-VALUE' });
      expect(await res.text()).not.toContain('SECRET-TOKEN-VALUE');
      const logged = logSpy.mock.calls.map((c) => String(c[0])).join('\n');
      expect(logged).not.toContain('SECRET-TOKEN-VALUE');
    });
  });

  describe('routing', () => {
    it('does not accept GET on the same path as a delete', async () => {
      const res = await app.request('/api/links/abc123', {
        headers: { 'x-management-token': TOKEN },
      });
      expect(res.status).toBe(404);
      expect(service.deleteLink).not.toHaveBeenCalled();
    });
  });
});
