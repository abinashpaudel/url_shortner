import type { ApiErrorBody } from '../types/link';

/** Every failed API call surfaces as this. `code` is the API's machine-readable error. */
export class ApiError extends Error {
  readonly code: string;
  readonly status: number;
  readonly requestId?: string;

  constructor(code: string, message: string, status: number, requestId?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    if (requestId) this.requestId = requestId;
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'DELETE';
  body?: unknown;
  /** Sent as x-management-token. Never put it in the URL. */
  managementToken?: string;
  signal?: AbortSignal;
}

function config(): { baseUrl: string; apiKey: string } {
  return {
    baseUrl: (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, ''),
    apiKey: import.meta.env.VITE_API_KEY ?? '',
  };
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiErrorBody).error === 'string' &&
    typeof (value as ApiErrorBody).message === 'string'
  );
}

function fallbackMessage(status: number): string {
  if (status === 429) return 'Too many requests. Wait a moment and try again.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  if (status === 404) return 'Not found.';
  return `Request failed (HTTP ${status}).`;
}

/**
 * The only place the app calls fetch. Adds x-api-key (and x-management-token when given),
 * parses JSON, and converts every non-2xx response into an ApiError.
 * Responses that are not the API's error envelope (e.g. API Gateway's own 404 or 429) still
 * produce an ApiError, with code "HTTP_<status>".
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { baseUrl, apiKey } = config();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (apiKey) headers['x-api-key'] = apiKey;
  if (options.body !== undefined) headers['Content-Type'] = 'application/json';
  if (options.managementToken) headers['x-management-token'] = options.managementToken;

  let res: Response;
  try {
    res = await fetch(`${baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      ...(options.body !== undefined && { body: JSON.stringify(options.body) }),
      ...(options.signal && { signal: options.signal }),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiError(
      'NETWORK_ERROR',
      'Could not reach the server. Check your connection and try again.',
      0,
    );
  }

  const text = await res.text();
  let data: unknown;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = undefined;
    }
  }

  if (!res.ok) {
    if (isErrorBody(data)) throw new ApiError(data.error, data.message, res.status, data.requestId);
    throw new ApiError(`HTTP_${res.status}`, fallbackMessage(res.status), res.status);
  }
  return data as T;
}
