import { createHash, timingSafeEqual } from 'crypto';
import type { MiddlewareHandler } from 'hono';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';
import { log } from '../utils/log';

export interface ApiKeyOptions {
  /** The expected key. When absent the check is skipped, unless `required` is true. */
  apiKey?: string;
  /** Refuse requests when no key is configured (production). Prevents failing open. */
  required: boolean;
}

function sameKey(presented: string, expected: string): boolean {
  // Hash both so the comparison is constant-time and length-independent.
  const a = createHash('sha256').update(presented).digest();
  const b = createHash('sha256').update(expected).digest();
  return timingSafeEqual(a, b);
}

/**
 * Requires a valid x-api-key header (SPECIFICATION.md 4.1, 4.4).
 * The key is shipped in the public frontend, so it limits casual scripted abuse; it is not a
 * user credential. Link ownership is proven separately by the management token.
 */
export function requireApiKey(options: ApiKeyOptions): MiddlewareHandler<AppEnv> {
  let warnedDisabled = false;

  return async (c, next) => {
    if (!options.apiKey) {
      if (options.required) {
        log('error', { event: 'api_key_not_configured', requestId: c.get('requestId') });
        throw new AppError('INTERNAL_ERROR', 'An unexpected error occurred.', 500);
      }
      if (!warnedDisabled) {
        warnedDisabled = true;
        log('warn', { event: 'api_key_disabled', reason: 'API_KEY not set outside production' });
      }
      await next();
      return;
    }

    const presented = c.req.header('x-api-key');
    if (!presented || !sameKey(presented, options.apiKey)) {
      throw new AppError('FORBIDDEN', 'Invalid or missing API key.', 403);
    }
    await next();
  };
}
