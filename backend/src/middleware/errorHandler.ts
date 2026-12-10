import type { ErrorHandler, NotFoundHandler } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';
import { log } from '../utils/log';

/**
 * Global error handler. Every error response has the shape { error, message, requestId }.
 * Unexpected errors are logged in full (stack included) but the client only sees an opaque message.
 */
export const errorHandler: ErrorHandler<AppEnv> = (err, c) => {
  const requestId = c.get('requestId');
  c.header('X-Request-ID', requestId);

  if (err instanceof AppError) {
    if (err.httpStatus === 401 || err.httpStatus === 403) {
      log('warn', { event: 'auth_failure', requestId, code: err.code, path: c.req.path });
    }
    return c.json(
      { error: err.code, message: err.message, requestId },
      err.httpStatus as ContentfulStatusCode,
    );
  }

  log('error', {
    event: 'unhandled_error',
    requestId,
    path: c.req.path,
    errorName: err.name,
    errorMessage: err.message,
    stack: err.stack,
  });
  return c.json(
    { error: 'INTERNAL_ERROR', message: 'An unexpected error occurred.', requestId },
    500,
  );
};

/** JSON 404 for routes that do not exist (Hono's default is plain text). */
export const notFoundHandler: NotFoundHandler<AppEnv> = (c) => {
  const requestId = c.get('requestId');
  return c.json({ error: 'NOT_FOUND', message: 'Resource not found.', requestId }, 404);
};
