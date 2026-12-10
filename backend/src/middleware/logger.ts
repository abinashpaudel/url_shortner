import type { MiddlewareHandler } from 'hono';
import type { AppEnv } from '../types/hono';
import { getClientIp } from '../utils/clientIp';
import { log } from '../utils/log';

/**
 * Logs one line when a request arrives and one when its response is ready.
 * Deliberately logs neither request nor response bodies (they can hold tokens)
 * and neither query strings nor headers other than User-Agent and the client IP.
 */
export const logger: MiddlewareHandler<AppEnv> = async (c, next) => {
  const start = Date.now();
  const requestId = c.get('requestId');

  log('info', {
    event: 'request',
    requestId,
    method: c.req.method,
    path: c.req.path,
    userAgent: c.req.header('user-agent') ?? '',
    ip: getClientIp(c.req.header('x-forwarded-for')),
  });

  await next();

  log('info', {
    event: 'response',
    requestId,
    status: c.res.status,
    durationMs: Date.now() - start,
  });
};
