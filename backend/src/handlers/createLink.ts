import type { Handler } from 'hono';
import type { LinkService } from '../services/LinkService';
import { AppError } from '../types/errors';
import type { AppEnv } from '../types/hono';
import type { CreateLinkInput } from '../types/link';
import { resolveBaseUrl } from '../utils/baseUrl';
import { getClientIp } from '../utils/clientIp';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Parses and type-checks the request body. Content rules (URL scheme, alias pattern,
 * expiry in the future) belong to LinkService; this only guarantees the shapes are right.
 */
function parseBody(body: unknown): Omit<CreateLinkInput, 'creatorIp'> {
  if (!isPlainObject(body)) {
    throw new AppError('INVALID_REQUEST', 'Request body must be a JSON object.', 400);
  }
  const { url, customAlias, expiresAt } = body;

  if (typeof url !== 'string') {
    throw new AppError('INVALID_URL', 'url is required and must be a string.', 400);
  }
  if (customAlias != null && typeof customAlias !== 'string') {
    throw new AppError('INVALID_ALIAS', 'customAlias must be a string.', 400);
  }
  if (expiresAt != null && typeof expiresAt !== 'string') {
    throw new AppError('INVALID_EXPIRY', 'expiresAt must be an ISO 8601 string.', 400);
  }

  return {
    url,
    // JSON null means "not provided", same as omitting the field.
    ...(typeof customAlias === 'string' && { customAlias }),
    ...(typeof expiresAt === 'string' && { expiresAt }),
  };
}

/** POST /api/links: creates a short link. */
export function createLinkHandler(linkService: LinkService, baseUrl?: string): Handler<AppEnv> {
  return async (c) => {
    let body: unknown;
    try {
      body = await c.req.json();
    } catch {
      throw new AppError('INVALID_REQUEST', 'Request body must be valid JSON.', 400);
    }

    const input = parseBody(body);
    const result = await linkService.createLink(
      { ...input, creatorIp: getClientIp(c.req.header('x-forwarded-for')) },
      resolveBaseUrl(c, baseUrl),
    );

    // The response carries the one-time management token, so it must never be cached.
    c.header('Cache-Control', 'no-store');
    return c.json(result, 201);
  };
}
