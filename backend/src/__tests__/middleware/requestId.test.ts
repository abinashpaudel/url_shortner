import { Hono } from 'hono';
import { requestId } from '../../middleware/requestId';
import type { AppEnv } from '../../types/hono';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function makeApp(): Hono<AppEnv> {
  const app = new Hono<AppEnv>();
  app.use('*', requestId);
  app.get('/ctx', (c) => c.json({ requestId: c.get('requestId') }));
  return app;
}

describe('requestId middleware', () => {
  it('adds an X-Request-ID response header when the request has none', async () => {
    const res = await makeApp().request('/ctx');
    expect(res.headers.get('X-Request-ID')).toBeTruthy();
  });

  it('generates a UUID v4 when none is supplied', async () => {
    const res = await makeApp().request('/ctx');
    expect(res.headers.get('X-Request-ID')).toMatch(UUID_V4);
  });

  it('propagates a valid incoming X-Request-ID', async () => {
    const res = await makeApp().request('/ctx', { headers: { 'X-Request-ID': 'trace-abc_123.x' } });
    expect(res.headers.get('X-Request-ID')).toBe('trace-abc_123.x');
  });

  it('sets requestId in the Hono context to the same value as the header', async () => {
    const res = await makeApp().request('/ctx');
    const body = (await res.json()) as { requestId: string };
    expect(body.requestId).toBe(res.headers.get('X-Request-ID'));
  });

  it('replaces an unsafe incoming ID with a generated one', async () => {
    const res = await makeApp().request('/ctx', {
      headers: { 'X-Request-ID': 'bad id <script>"quotes"' },
    });
    expect(res.headers.get('X-Request-ID')).toMatch(UUID_V4);
  });

  it('replaces an over-long incoming ID', async () => {
    const res = await makeApp().request('/ctx', { headers: { 'X-Request-ID': 'a'.repeat(129) } });
    expect(res.headers.get('X-Request-ID')).toMatch(UUID_V4);
  });

  it('generates a different ID for each request', async () => {
    const app = makeApp();
    const a = (await app.request('/ctx')).headers.get('X-Request-ID');
    const b = (await app.request('/ctx')).headers.get('X-Request-ID');
    expect(a).not.toBe(b);
  });
});
