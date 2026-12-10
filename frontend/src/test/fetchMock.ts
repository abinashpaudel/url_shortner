import { vi } from 'vitest';

export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
}

/** Replaces global fetch. Responses are served in order; calls are recorded for assertions. */
export function mockFetch(...responses: Array<{ status: number; body?: unknown; raw?: string }>) {
  const calls: Call[] = [];
  const queue = [...responses];
  const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const headers: Record<string, string> = {};
    new Headers(init.headers).forEach((value, key) => {
      headers[key] = value;
    });
    calls.push({
      url: String(input),
      method: init.method ?? 'GET',
      headers,
      body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined,
    });
    const next = queue.shift() ?? { status: 500, body: { error: 'NO_MOCK', message: 'no mock' } };
    const text = next.raw ?? (next.body === undefined ? '' : JSON.stringify(next.body));
    return new Response(next.status === 204 ? null : text, { status: next.status });
  });
  vi.stubGlobal('fetch', fn);
  return { calls, fn };
}
