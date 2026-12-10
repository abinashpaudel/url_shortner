import { randomUUID } from 'crypto';
import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types/hono';

// Accept a caller-supplied ID only if it is short and made of safe characters,
// so it cannot inject anything into logs or response headers.
const SAFE_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

/** Assigns every request an ID (propagating a safe incoming X-Request-ID) and echoes it back. */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header('x-request-id');
  const id = incoming && SAFE_REQUEST_ID.test(incoming) ? incoming : randomUUID();
  c.set('requestId', id);
  c.header('X-Request-ID', id);
  await next();
};
