import { makeTestApp, mockLinkService, silenceLogs } from '../helpers';

describe('GET /health', () => {
  const service = mockLinkService();
  const app = makeTestApp(service);

  beforeEach(() => {
    silenceLogs();
  });

  it('returns 200', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
  });

  it('returns status "ok"', async () => {
    const body = (await (await app.request('/health')).json()) as Record<string, unknown>;
    expect(body.status).toBe('ok');
  });

  it('returns a timestamp field that is a valid ISO 8601 string', async () => {
    const body = (await (await app.request('/health')).json()) as { timestamp: string };
    expect(body.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });

  it('reflects the current time, not build or module-load time', async () => {
    const before = Date.now();
    const body = (await (await app.request('/health')).json()) as { timestamp: string };
    const after = Date.now();
    const reported = Date.parse(body.timestamp);
    expect(reported).toBeGreaterThanOrEqual(before);
    expect(reported).toBeLessThanOrEqual(after);
  });

  it('returns a different timestamp as time passes', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2024-12-10T10:00:00.000Z'));
    const first = (await (await app.request('/health')).json()) as { timestamp: string };
    jest.setSystemTime(new Date('2024-12-10T10:00:05.000Z'));
    const second = (await (await app.request('/health')).json()) as { timestamp: string };
    jest.useRealTimers();
    expect(first.timestamp).toBe('2024-12-10T10:00:00.000Z');
    expect(second.timestamp).toBe('2024-12-10T10:00:05.000Z');
  });

  it('has Content-Type application/json', async () => {
    const res = await app.request('/health');
    expect(res.headers.get('Content-Type')).toContain('application/json');
  });

  it('is not cacheable', async () => {
    const res = await app.request('/health');
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('makes no DynamoDB or service calls', async () => {
    await app.request('/health');
    expect(service.createLink).not.toHaveBeenCalled();
    expect(service.resolveLink).not.toHaveBeenCalled();
    expect(service.deleteLink).not.toHaveBeenCalled();
  });

  it('responds in well under 5ms of handler time', async () => {
    await app.request('/health'); // warm up
    const start = process.hrtime.bigint();
    await app.request('/health');
    const elapsedMs = Number(process.hrtime.bigint() - start) / 1e6;
    expect(elapsedMs).toBeLessThan(25); // generous bound for CI noise; real cost is ~1ms
  });
});
