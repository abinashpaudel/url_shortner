import type { Handler } from 'hono';
import type { AppEnv } from '../types/hono';

/**
 * GET /health: liveness check. Deliberately makes no I/O calls, so it answers even when
 * DynamoDB is unavailable and responds in microseconds.
 */
export const healthHandler: Handler<AppEnv> = (c) => {
  c.header('Cache-Control', 'no-store');
  return c.json({ status: 'ok', timestamp: new Date().toISOString() });
};
