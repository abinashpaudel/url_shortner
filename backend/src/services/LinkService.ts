import { LinkAlreadyExistsError, LinkRepository } from '../repositories/LinkRepository';
import { AppError } from '../types/errors';
import type { CreateLinkInput, CreateLinkResult, LinkItem, ResolveResult } from '../types/link';
import { generateCode } from '../utils/codeGenerator';
import { hashIp } from '../utils/hashIp';
import { generateToken, hashToken, verifyToken } from '../utils/tokenGenerator';
import {
  isReservedAlias,
  isValidCodeFormat,
  normalizeUrl,
  validateAlias,
  validateUrl,
} from './ValidationService';

const MAX_CODE_ATTEMPTS = 3;

// Strict ISO 8601 date-time with a timezone. Date.parse alone accepts many looser formats.
const ISO_8601 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/;

/** Business rules for creating, resolving and deleting short links. */
export class LinkService {
  private readonly defaultBaseUrl: string;

  /**
   * @param repository data access for the url-links table
   * @param defaultBaseUrl public origin used to build short URLs when the caller does not
   *        supply one, e.g. "https://sho.rt"
   */
  constructor(
    private readonly repository: LinkRepository,
    defaultBaseUrl: string,
  ) {
    this.defaultBaseUrl = defaultBaseUrl;
  }

  /**
   * Validates input, stores a new link and returns it with its raw management token.
   * Only the token's hash is stored; the raw token is returned once and cannot be recovered.
   * @param baseUrl public origin of this service for this request (see resolveBaseUrl).
   *        Used to build the short URL and to reject links that point back at the service.
   * @throws AppError INVALID_URL, INVALID_ALIAS, ALIAS_RESERVED, INVALID_EXPIRY,
   *         EXPIRY_IN_PAST, ALIAS_TAKEN, CODE_COLLISION
   */
  async createLink(
    input: CreateLinkInput,
    baseUrl: string = this.defaultBaseUrl,
  ): Promise<CreateLinkResult> {
    const nowMs = Date.now();
    const origin = baseUrl.replace(/\/+$/, '');

    const urlCheck = validateUrl(input.url);
    if (!urlCheck.valid) {
      throw new AppError(urlCheck.error, urlCheck.message, 400);
    }
    const originalUrl = normalizeUrl(input.url);
    // A short link to another short link hides the real destination and can form redirect loops.
    if (new URL(originalUrl).host === new URL(origin).host) {
      throw new AppError('INVALID_URL', 'Links to this service cannot be shortened.', 400);
    }

    if (input.customAlias !== undefined) {
      const aliasCheck = validateAlias(input.customAlias);
      if (!aliasCheck.valid) {
        throw new AppError(aliasCheck.error, aliasCheck.message, 400);
      }
    }

    const expiresAtSeconds = this.parseExpiry(input.expiresAt, nowMs);

    const managementToken = generateToken();
    const baseItem: Omit<LinkItem, 'code' | 'isCustomAlias'> = {
      originalUrl,
      createdAt: new Date(nowMs).toISOString(),
      ...(expiresAtSeconds !== undefined && { expiresAt: expiresAtSeconds }),
      managementTokenHash: hashToken(managementToken),
      clickCount: 0,
      creatorIpHash: hashIp(input.creatorIp),
    };

    const item =
      input.customAlias !== undefined
        ? await this.storeCustomAlias(input.customAlias, baseItem)
        : await this.storeRandomCode(baseItem);

    return {
      code: item.code,
      shortUrl: `${origin}/${item.code}`,
      originalUrl: item.originalUrl,
      ...(item.expiresAt !== undefined && {
        expiresAt: new Date(item.expiresAt * 1000).toISOString(),
      }),
      managementToken,
      createdAt: item.createdAt,
    };
  }

  /**
   * Looks up a code and reports whether it can be redirected.
   * Expiry is checked here as well as by DynamoDB TTL, because TTL deletion can lag by up to 48 hours.
   */
  async resolveLink(code: string): Promise<ResolveResult> {
    // Stored codes always match this format, so anything else (favicon.ico, junk, oversized
    // paths) is a guaranteed miss and does not need a database read.
    if (!isValidCodeFormat(code)) return { found: false, reason: 'NOT_FOUND' };

    const item = await this.repository.getByCode(code);
    if (!item) return { found: false, reason: 'NOT_FOUND' };

    if (item.expiresAt !== undefined && item.expiresAt < Date.now() / 1000) {
      return { found: false, reason: 'EXPIRED' };
    }
    return { found: true, originalUrl: item.originalUrl };
  }

  /**
   * Adds one to the link's click counter. Called on each successful redirect.
   * @throws on repository errors (the redirect handler catches and logs them).
   */
  async incrementClickCount(code: string): Promise<void> {
    await this.repository.incrementClickCount(code);
  }

  /**
   * Deletes a link if the presented management token matches.
   * @throws AppError NOT_FOUND, UNAUTHORIZED
   */
  async deleteLink(code: string, token: string): Promise<void> {
    await this.getAuthorizedLink(code, token);
    await this.repository.delete(code);
  }

  /**
   * Returns the link if it exists and the presented management token matches its stored hash.
   * The comparison is constant-time (verifyToken).
   * @throws AppError NOT_FOUND, UNAUTHORIZED
   */
  async getAuthorizedLink(code: string, token: string): Promise<LinkItem> {
    const item = isValidCodeFormat(code) ? await this.repository.getByCode(code) : null;
    if (!item) {
      throw new AppError('NOT_FOUND', 'Short code does not exist.', 404);
    }
    if (!verifyToken(token, item.managementTokenHash)) {
      throw new AppError('UNAUTHORIZED', 'Invalid or missing token.', 401);
    }
    return item;
  }

  /** Returns the expiry as Unix epoch seconds, or undefined when no expiry was requested. */
  private parseExpiry(expiresAt: unknown, nowMs: number): number | undefined {
    if (expiresAt === undefined) return undefined;

    if (typeof expiresAt !== 'string' || !ISO_8601.test(expiresAt)) {
      throw new AppError('INVALID_EXPIRY', 'expiresAt must be an ISO 8601 date-time.', 400);
    }
    const expiresMs = Date.parse(expiresAt);
    if (Number.isNaN(expiresMs)) {
      throw new AppError('INVALID_EXPIRY', 'expiresAt must be an ISO 8601 date-time.', 400);
    }
    if (expiresMs <= nowMs) {
      throw new AppError('EXPIRY_IN_PAST', 'expiresAt must be in the future.', 422);
    }
    return Math.floor(expiresMs / 1000);
  }

  private async storeCustomAlias(
    alias: string,
    baseItem: Omit<LinkItem, 'code' | 'isCustomAlias'>,
  ): Promise<LinkItem> {
    const item: LinkItem = { ...baseItem, code: alias, isCustomAlias: true };
    try {
      await this.repository.create(item);
    } catch (err) {
      if (err instanceof LinkAlreadyExistsError) {
        throw new AppError('ALIAS_TAKEN', 'This alias is already in use.', 409);
      }
      throw err;
    }
    return item;
  }

  /**
   * Generates random codes until one is stored. The repository's conditional write is the
   * collision check, so there is no check-then-write race between concurrent requests.
   */
  private async storeRandomCode(
    baseItem: Omit<LinkItem, 'code' | 'isCustomAlias'>,
  ): Promise<LinkItem> {
    for (let attempt = 0; attempt < MAX_CODE_ATTEMPTS; attempt++) {
      const code = generateCode();
      // A random code that spells a reserved word would be shadowed by the system route.
      if (isReservedAlias(code)) continue;

      const item: LinkItem = { ...baseItem, code, isCustomAlias: false };
      try {
        await this.repository.create(item);
        return item;
      } catch (err) {
        if (err instanceof LinkAlreadyExistsError) continue;
        throw err;
      }
    }
    throw new AppError('CODE_COLLISION', 'Could not allocate a unique code. Try again.', 409);
  }
}
