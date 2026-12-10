import { Hono } from 'hono';
import { logger } from '../../middleware/logger';
import { requestId } from '../../middleware/requestId';
import type { AppEnv } from '../../types/hono';

type LogLine = Record<string, unknown>;

function makeApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', requestId);
  app.use('*', logger);
  app.get('/hello', (c) => c.json({ secret: 'RESPONSE-BODY-SECRET' }, 201));
  app.post('/echo', async (c) => c.json({ received: await c.req.text() }));
  return app;
}

function captureLogs(): { lines: () => LogLine[]; raw: () => string } {
  const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
  return {
    lines: () => spy.mock.calls.map((call) => JSON.parse(String(call[0])) as LogLine),
    raw: () => spy.mock.calls.map((call) => String(call[0])).join('\n'),
  };
}

describe('logger middleware', () => {
  it('logs a request event and a response event for each request', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello');
    expect(logs.lines().map((l) => l.event)).toEqual(['request', 'response']);
  });

  it('emits valid JSON on every line', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello');
    expect(() => logs.lines()).not.toThrow();
  });

  it('request line includes requestId, method, path, userAgent and ip', async () => {
    const logs = captureLogs();
    const res = await makeApp().request('/hello', {
      headers: { 'User-Agent': 'jest-agent', 'X-Forwarded-For': '203.0.113.7, 10.0.0.1' },
    });
    expect(logs.lines()[0]).toEqual({
      level: 'info',
      event: 'request',
      requestId: res.headers.get('X-Request-ID'),
      method: 'GET',
      path: '/hello',
      userAgent: 'jest-agent',
      ip: '203.0.113.7',
    });
  });

  it('response line includes requestId, status and durationMs', async () => {
    const logs = captureLogs();
    const res = await makeApp().request('/hello');
    const line = logs.lines()[1];
    expect(line).toMatchObject({
      level: 'info',
      event: 'response',
      requestId: res.headers.get('X-Request-ID'),
      status: 201,
    });
    expect(typeof line?.durationMs).toBe('number');
    expect(line?.durationMs as number).toBeGreaterThanOrEqual(0);
  });

  it('falls back to "unknown" when there is no X-Forwarded-For', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello');
    expect(logs.lines()[0]?.ip).toBe('unknown');
  });

  it('does not log the request body', async () => {
    const logs = captureLogs();
    await makeApp().request('/echo', { method: 'POST', body: 'REQUEST-BODY-SECRET' });
    expect(logs.raw()).not.toContain('REQUEST-BODY-SECRET');
  });

  it('does not log the response body', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello');
    expect(logs.raw()).not.toContain('RESPONSE-BODY-SECRET');
  });

  it('does not log query strings, which could carry secrets', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello?token=QUERY-SECRET');
    expect(logs.raw()).not.toContain('QUERY-SECRET');
  });

  it('does not log sensitive headers', async () => {
    const logs = captureLogs();
    await makeApp().request('/hello', {
      headers: { 'x-management-token': 'TOKEN-SECRET', 'x-api-key': 'KEY-SECRET' },
    });
    expect(logs.raw()).not.toContain('TOKEN-SECRET');
    expect(logs.raw()).not.toContain('KEY-SECRET');
  });
});
