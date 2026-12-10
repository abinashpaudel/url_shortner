import app from '../app';

describe('app wiring', () => {
  beforeEach(() => {
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
  });

  it('applies requestId to successful responses', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('X-Request-ID')).toBeTruthy();
  });

  it('logs request and response events', async () => {
    const spy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
    await app.request('/health');
    const events = spy.mock.calls.map((c) => (JSON.parse(String(c[0])) as { event: string }).event);
    expect(events).toEqual(['request', 'response']);
  });

  it('returns the JSON error envelope for unknown routes', async () => {
    const res = await app.request('/no/such/route');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({
      error: 'NOT_FOUND',
      message: 'Resource not found.',
      requestId: res.headers.get('X-Request-ID'),
    });
  });
});
