import { Hono } from 'hono';
import { errorHandler, notFoundHandler } from '../../middleware/errorHandler';
import { requestId } from '../../middleware/requestId';
import { AppError, type AppErrorCode } from '../../types/errors';
import type { AppEnv } from '../../types/hono';

function makeApp(thrower: () => never): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', requestId);
  app.get('/boom', () => thrower());
  app.onError(errorHandler);
  app.notFound(notFoundHandler);
  return app;
}

interface ErrorBody {
  error: string;
  message: string;
  requestId: string;
}

describe('errorHandler middleware', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  describe('AppError mapping', () => {
    it.each<[AppErrorCode, number]>([
      ['INVALID_URL', 400],
      ['INVALID_ALIAS', 400],
      ['EXPIRY_IN_PAST', 422],
      ['UNAUTHORIZED', 401],
      ['NOT_FOUND', 404],
      ['ALIAS_TAKEN', 409],
    ])('maps %s to HTTP %i with the standard envelope', async (code, status) => {
      const app = makeApp(() => {
        throw new AppError(code, 'Something specific.', status);
      });
      const res = await app.request('/boom');
      expect(res.status).toBe(status);
      const body = (await res.json()) as ErrorBody;
      expect(body).toEqual({
        error: code,
        message: 'Something specific.',
        requestId: res.headers.get('X-Request-ID'),
      });
    });

    it('logs authentication failures as warnings', async () => {
      const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      const app = makeApp(() => {
        throw new AppError('UNAUTHORIZED', 'nope', 401);
      });
      await app.request('/boom');
      const line = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, unknown>;
      expect(line).toMatchObject({ level: 'warn', event: 'auth_failure', code: 'UNAUTHORIZED' });
    });

    it('does not log ordinary client errors as errors', async () => {
      const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      const app = makeApp(() => {
        throw new AppError('INVALID_URL', 'bad', 400);
      });
      await app.request('/boom');
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('unexpected errors', () => {
    const secretError = (): never => {
      throw new Error('DynamoDB connection string leaked: SECRET-DETAIL');
    };

    it('returns 500 with an opaque INTERNAL_ERROR envelope', async () => {
      const res = await makeApp(secretError).request('/boom');
      expect(res.status).toBe(500);
      expect(await res.json()).toEqual({
        error: 'INTERNAL_ERROR',
        message: 'An unexpected error occurred.',
        requestId: res.headers.get('X-Request-ID'),
      });
    });

    it('does not expose the original error message', async () => {
      const res = await makeApp(secretError).request('/boom');
      expect(await res.text()).not.toContain('SECRET-DETAIL');
    });

    it('does not expose a stack trace or file paths', async () => {
      const text = await (await makeApp(secretError).request('/boom')).text();
      expect(text).not.toMatch(/\bat\s/);
      expect(text).not.toContain('node_modules');
      expect(text).not.toContain('.ts:');
      expect(text).not.toContain('stack');
    });

    it('logs the error with its full stack trace', async () => {
      const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      await makeApp(secretError).request('/boom');
      const line = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, string>;
      expect(line).toMatchObject({ level: 'error', event: 'unhandled_error' });
      expect(line.errorMessage).toContain('SECRET-DETAIL');
      expect(line.stack).toContain('Error: DynamoDB connection string leaked');
      expect(line.stack).toContain('errorHandler.test.ts');
    });

    it('correlates the log line with the response via requestId', async () => {
      const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
      const res = await makeApp(secretError).request('/boom');
      const line = JSON.parse(String(spy.mock.calls[0]?.[0])) as Record<string, string>;
      expect(line.requestId).toBe(res.headers.get('X-Request-ID'));
    });
  });

  describe('response shape', () => {
    it('returns JSON with an X-Request-ID header on errors', async () => {
      const res = await makeApp(() => {
        throw new AppError('NOT_FOUND', 'x', 404);
      }).request('/boom');
      expect(res.headers.get('Content-Type')).toContain('application/json');
      expect(res.headers.get('X-Request-ID')).toBeTruthy();
    });

    it('echoes a caller-supplied request ID in the body and header', async () => {
      const res = await makeApp(() => {
        throw new AppError('NOT_FOUND', 'x', 404);
      }).request('/boom', { headers: { 'X-Request-ID': 'my-trace-1' } });
      expect(res.headers.get('X-Request-ID')).toBe('my-trace-1');
      expect(((await res.json()) as ErrorBody).requestId).toBe('my-trace-1');
    });
  });

  describe('notFoundHandler', () => {
    it('returns a JSON 404 with the standard envelope for unknown routes', async () => {
      const res = await makeApp(() => {
        throw new Error('unused');
      }).request('/does-not-exist');
      expect(res.status).toBe(404);
      expect(res.headers.get('Content-Type')).toContain('application/json');
      expect(await res.json()).toEqual({
        error: 'NOT_FOUND',
        message: 'Resource not found.',
        requestId: res.headers.get('X-Request-ID'),
      });
    });
  });
});
