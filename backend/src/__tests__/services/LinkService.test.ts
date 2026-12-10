import { LinkAlreadyExistsError, LinkRepository } from '../../repositories/LinkRepository';
import { LinkService } from '../../services/LinkService';
import { AppError } from '../../types/errors';
import type { LinkItem } from '../../types/link';
import { generateCode } from '../../utils/codeGenerator';
import { hashIp } from '../../utils/hashIp';
import { generateToken, hashToken, verifyToken } from '../../utils/tokenGenerator';

jest.mock('../../utils/codeGenerator');
jest.mock('../../utils/tokenGenerator', () => ({
  ...jest.requireActual('../../utils/tokenGenerator'),
  generateToken: jest.fn(),
  verifyToken: jest.fn(),
}));

const { verifyToken: realVerifyToken } = jest.requireActual<
  typeof import('../../utils/tokenGenerator')
>('../../utils/tokenGenerator');

const FIXED_NOW = new Date('2024-12-10T10:00:00.000Z');
const FIXED_TOKEN = '550e8400-e29b-41d4-a716-446655440000';
const BASE_URL = 'https://sho.rt';

const mockedGenerateCode = generateCode as jest.MockedFunction<typeof generateCode>;
const mockedGenerateToken = generateToken as jest.MockedFunction<typeof generateToken>;
const mockedVerifyToken = verifyToken as jest.MockedFunction<typeof verifyToken>;

function makeRepo(): jest.Mocked<LinkRepository> {
  return {
    getByCode: jest.fn(),
    create: jest.fn(),
    delete: jest.fn(),
    incrementClickCount: jest.fn(),
  } as unknown as jest.Mocked<LinkRepository>;
}

function expectAppError(error: unknown, code: string, httpStatus: number): void {
  expect(error).toBeInstanceOf(AppError);
  expect(error).toMatchObject({ code, httpStatus });
}

async function catchError(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (err) {
    return err;
  }
  throw new Error('Expected promise to reject');
}

describe('LinkService', () => {
  let repo: jest.Mocked<LinkRepository>;
  let service: LinkService;

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(FIXED_NOW);
    repo = makeRepo();
    repo.create.mockResolvedValue(undefined);
    service = new LinkService(repo, BASE_URL);
    mockedGenerateCode.mockReturnValue('abc123');
    mockedGenerateToken.mockReturnValue(FIXED_TOKEN);
    // Real constant-time comparison unless a test overrides it.
    mockedVerifyToken.mockImplementation(realVerifyToken);
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('createLink', () => {
    const input = { url: 'https://example.com/long/path', creatorIp: '1.2.3.4' };

    describe('happy path', () => {
      it('returns a fully populated result', async () => {
        const result = await service.createLink(input);
        expect(result).toEqual({
          code: 'abc123',
          shortUrl: 'https://sho.rt/abc123',
          originalUrl: 'https://example.com/long/path',
          managementToken: FIXED_TOKEN,
          createdAt: '2024-12-10T10:00:00.000Z',
        });
      });

      it('generates a random code when no alias is given', async () => {
        await service.createLink(input);
        expect(mockedGenerateCode).toHaveBeenCalledTimes(1);
      });

      it('stores the token hash, never the raw token', async () => {
        await service.createLink(input);
        const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
        expect(stored.managementTokenHash).toBe(hashToken(FIXED_TOKEN));
        expect(JSON.stringify(stored)).not.toContain(FIXED_TOKEN);
        expect(stored).not.toHaveProperty('managementToken');
      });

      it('returns the raw token to the caller but not the hash', async () => {
        const result = await service.createLink(input);
        expect(result.managementToken).toBe(FIXED_TOKEN);
        expect(JSON.stringify(result)).not.toContain(hashToken(FIXED_TOKEN));
      });

      it('stores a hashed creator IP, not the raw IP', async () => {
        await service.createLink(input);
        const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
        expect(stored.creatorIpHash).toBe(hashIp('1.2.3.4'));
        expect(JSON.stringify(stored)).not.toContain('1.2.3.4');
      });

      it('stores the expected item shape', async () => {
        await service.createLink(input);
        expect(repo.create).toHaveBeenCalledWith({
          code: 'abc123',
          originalUrl: 'https://example.com/long/path',
          createdAt: '2024-12-10T10:00:00.000Z',
          managementTokenHash: hashToken(FIXED_TOKEN),
          clickCount: 0,
          creatorIpHash: hashIp('1.2.3.4'),
          isCustomAlias: false,
        });
      });

      it('does not set expiresAt when none is requested', async () => {
        const result = await service.createLink(input);
        const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
        expect(stored).not.toHaveProperty('expiresAt');
        expect(result).not.toHaveProperty('expiresAt');
      });

      it('tolerates a trailing slash on the base URL', async () => {
        const result = await new LinkService(repo, 'https://sho.rt/').createLink(input);
        expect(result.shortUrl).toBe('https://sho.rt/abc123');
      });
    });

    describe('URL normalisation (TASK-016)', () => {
      it('stores and returns the normalised form of the URL', async () => {
        const result = await service.createLink({ ...input, url: 'https://例え.jp/パス?q=a b' });
        const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
        expect(stored.originalUrl).toBe('https://xn--r8jz45g.jp/%E3%83%91%E3%82%B9?q=a%20b');
        expect(result.originalUrl).toBe(stored.originalUrl);
      });

      it('rejects a link pointing back at this service', async () => {
        const err = await catchError(
          service.createLink({ ...input, url: 'https://sho.rt/abc123' }),
        );
        expectAppError(err, 'INVALID_URL', 400);
        expect(repo.create).not.toHaveBeenCalled();
      });

      it('rejects a self-link regardless of letter case', async () => {
        const err = await catchError(service.createLink({ ...input, url: 'HTTPS://SHO.RT/x' }));
        expectAppError(err, 'INVALID_URL', 400);
      });

      it('allows other subdomains of the same parent domain', async () => {
        await expect(
          service.createLink({ ...input, url: 'https://docs.sho.rt/page' }),
        ).resolves.toMatchObject({ code: 'abc123' });
      });
    });

    describe('URL validation', () => {
      it('throws INVALID_URL (400) for an invalid URL', async () => {
        const err = await catchError(service.createLink({ ...input, url: 'javascript:alert(1)' }));
        expectAppError(err, 'INVALID_URL', 400);
      });

      it('does not touch the repository when the URL is invalid', async () => {
        await catchError(service.createLink({ ...input, url: 'http://169.254.169.254' }));
        expect(repo.create).not.toHaveBeenCalled();
        expect(mockedGenerateCode).not.toHaveBeenCalled();
      });
    });

    describe('custom alias', () => {
      const withAlias = { ...input, customAlias: 'my-link' };

      it('uses the alias as the code and does not generate one', async () => {
        const result = await service.createLink(withAlias);
        expect(result.code).toBe('my-link');
        expect(result.shortUrl).toBe('https://sho.rt/my-link');
        expect(mockedGenerateCode).not.toHaveBeenCalled();
      });

      it('marks the stored item as a custom alias', async () => {
        await service.createLink(withAlias);
        expect(repo.create).toHaveBeenCalledWith(
          expect.objectContaining({ code: 'my-link', isCustomAlias: true }),
        );
      });

      it('throws ALIAS_TAKEN (409) when the alias already exists', async () => {
        repo.create.mockRejectedValue(new LinkAlreadyExistsError('my-link'));
        expectAppError(await catchError(service.createLink(withAlias)), 'ALIAS_TAKEN', 409);
      });

      it('does not retry when the alias is taken', async () => {
        repo.create.mockRejectedValue(new LinkAlreadyExistsError('my-link'));
        await catchError(service.createLink(withAlias));
        expect(repo.create).toHaveBeenCalledTimes(1);
      });

      it('throws INVALID_ALIAS (400) for a malformed alias', async () => {
        const err = await catchError(service.createLink({ ...input, customAlias: '../etc' }));
        expectAppError(err, 'INVALID_ALIAS', 400);
        expect(repo.create).not.toHaveBeenCalled();
      });

      it('throws INVALID_ALIAS for an empty alias rather than silently generating one', async () => {
        const err = await catchError(service.createLink({ ...input, customAlias: '' }));
        expectAppError(err, 'INVALID_ALIAS', 400);
      });

      it('throws ALIAS_RESERVED (400) for a reserved alias', async () => {
        const err = await catchError(service.createLink({ ...input, customAlias: 'admin' }));
        expectAppError(err, 'ALIAS_RESERVED', 400);
        expect(repo.create).not.toHaveBeenCalled();
      });

      it('propagates unexpected repository errors', async () => {
        repo.create.mockRejectedValue(new Error('boom'));
        await expect(service.createLink(withAlias)).rejects.toThrow('boom');
      });
    });

    describe('expiry', () => {
      it('stores expiresAt as Unix epoch seconds', async () => {
        await service.createLink({ ...input, expiresAt: '2024-12-11T10:00:00Z' });
        const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
        expect(stored.expiresAt).toBe(Math.floor(Date.parse('2024-12-11T10:00:00Z') / 1000));
      });

      it('returns expiresAt as an ISO 8601 string', async () => {
        const result = await service.createLink({ ...input, expiresAt: '2024-12-11T10:00:00Z' });
        expect(result.expiresAt).toBe('2024-12-11T10:00:00.000Z');
      });

      it('accepts a timezone offset', async () => {
        const result = await service.createLink({
          ...input,
          expiresAt: '2024-12-11T12:00:00+02:00',
        });
        expect(result.expiresAt).toBe('2024-12-11T10:00:00.000Z');
      });

      it('throws EXPIRY_IN_PAST (422) for a past expiry', async () => {
        const err = await catchError(
          service.createLink({ ...input, expiresAt: '2024-12-10T09:59:59Z' }),
        );
        expectAppError(err, 'EXPIRY_IN_PAST', 422);
        expect(repo.create).not.toHaveBeenCalled();
      });

      it('throws EXPIRY_IN_PAST when expiry is exactly now', async () => {
        const err = await catchError(
          service.createLink({ ...input, expiresAt: '2024-12-10T10:00:00Z' }),
        );
        expectAppError(err, 'EXPIRY_IN_PAST', 422);
      });

      it.each(['tomorrow', '12/31/2030', '2030-12-31', '2030-12-31T10:00:00', '', 'NaN'])(
        'throws INVALID_EXPIRY (400) for the non-ISO value %p',
        async (expiresAt) => {
          const err = await catchError(service.createLink({ ...input, expiresAt }));
          expectAppError(err, 'INVALID_EXPIRY', 400);
        },
      );

      it('throws INVALID_EXPIRY for a non-string expiresAt', async () => {
        const err = await catchError(
          service.createLink({ ...input, expiresAt: 12345 as unknown as string }),
        );
        expectAppError(err, 'INVALID_EXPIRY', 400);
      });

      it('throws INVALID_EXPIRY for a well-shaped but impossible date', async () => {
        const err = await catchError(
          service.createLink({ ...input, expiresAt: '2030-13-45T25:61:00Z' }),
        );
        expectAppError(err, 'INVALID_EXPIRY', 400);
      });
    });

    describe('code collisions', () => {
      it('retries with a new code after a collision', async () => {
        mockedGenerateCode.mockReturnValueOnce('aaaaaa').mockReturnValueOnce('bbbbbb');
        repo.create.mockRejectedValueOnce(new LinkAlreadyExistsError('aaaaaa'));
        const result = await service.createLink(input);
        expect(result.code).toBe('bbbbbb');
        expect(repo.create).toHaveBeenCalledTimes(2);
      });

      it('succeeds on the third attempt after two collisions', async () => {
        mockedGenerateCode
          .mockReturnValueOnce('aaaaaa')
          .mockReturnValueOnce('bbbbbb')
          .mockReturnValueOnce('cccccc');
        repo.create
          .mockRejectedValueOnce(new LinkAlreadyExistsError('aaaaaa'))
          .mockRejectedValueOnce(new LinkAlreadyExistsError('bbbbbb'));
        const result = await service.createLink(input);
        expect(result.code).toBe('cccccc');
      });

      it('throws CODE_COLLISION (409) after 3 consecutive collisions', async () => {
        repo.create.mockRejectedValue(new LinkAlreadyExistsError('abc123'));
        expectAppError(await catchError(service.createLink(input)), 'CODE_COLLISION', 409);
        expect(repo.create).toHaveBeenCalledTimes(3);
      });

      it('does not retry on unexpected repository errors', async () => {
        repo.create.mockRejectedValue(new Error('boom'));
        await expect(service.createLink(input)).rejects.toThrow('boom');
        expect(repo.create).toHaveBeenCalledTimes(1);
      });

      it('skips a random code that spells a reserved word', async () => {
        mockedGenerateCode.mockReturnValueOnce('static').mockReturnValueOnce('good12');
        const result = await service.createLink(input);
        expect(result.code).toBe('good12');
        expect(repo.create).toHaveBeenCalledTimes(1);
      });
    });
  });

  describe('resolveLink', () => {
    const item: LinkItem = {
      code: 'abc123',
      originalUrl: 'https://example.com/target',
      createdAt: '2024-12-01T00:00:00.000Z',
      managementTokenHash: hashToken(FIXED_TOKEN),
      clickCount: 0,
      creatorIpHash: hashIp('1.2.3.4'),
      isCustomAlias: false,
    };
    const nowSeconds = FIXED_NOW.getTime() / 1000;

    it('returns the original URL for a link with no expiry', async () => {
      repo.getByCode.mockResolvedValue(item);
      await expect(service.resolveLink('abc123')).resolves.toEqual({
        found: true,
        originalUrl: 'https://example.com/target',
      });
      expect(repo.getByCode).toHaveBeenCalledWith('abc123');
    });

    it.each(['favicon.ico', '..', 'ab', 'a'.repeat(51), 'a b', ''])(
      'returns NOT_FOUND for the impossible code %p without querying the database',
      async (code) => {
        await expect(service.resolveLink(code)).resolves.toEqual({
          found: false,
          reason: 'NOT_FOUND',
        });
        expect(repo.getByCode).not.toHaveBeenCalled();
      },
    );

    it('returns NOT_FOUND when the repository returns null', async () => {
      repo.getByCode.mockResolvedValue(null);
      await expect(service.resolveLink('nope')).resolves.toEqual({
        found: false,
        reason: 'NOT_FOUND',
      });
    });

    it('returns EXPIRED when expiresAt is in the past', async () => {
      repo.getByCode.mockResolvedValue({ ...item, expiresAt: nowSeconds - 1 });
      await expect(service.resolveLink('abc123')).resolves.toEqual({
        found: false,
        reason: 'EXPIRED',
      });
    });

    it('returns found when expiresAt is in the future', async () => {
      repo.getByCode.mockResolvedValue({ ...item, expiresAt: nowSeconds + 3600 });
      await expect(service.resolveLink('abc123')).resolves.toMatchObject({ found: true });
    });

    it('still resolves in the instant that expiresAt equals now', async () => {
      repo.getByCode.mockResolvedValue({ ...item, expiresAt: nowSeconds });
      await expect(service.resolveLink('abc123')).resolves.toMatchObject({ found: true });
    });

    it('treats a link as expired the moment time passes expiresAt', async () => {
      repo.getByCode.mockResolvedValue({ ...item, expiresAt: nowSeconds + 1 });
      await expect(service.resolveLink('abc123')).resolves.toMatchObject({ found: true });
      jest.setSystemTime(new Date(FIXED_NOW.getTime() + 2000));
      await expect(service.resolveLink('abc123')).resolves.toMatchObject({
        found: false,
        reason: 'EXPIRED',
      });
    });

    it('propagates repository errors', async () => {
      repo.getByCode.mockRejectedValue(new Error('boom'));
      await expect(service.resolveLink('abc123')).rejects.toThrow('boom');
    });
  });

  describe('getAuthorizedLink', () => {
    const item: LinkItem = {
      code: 'abc123',
      originalUrl: 'https://example.com/target',
      createdAt: '2024-12-01T00:00:00.000Z',
      managementTokenHash: hashToken(FIXED_TOKEN),
      clickCount: 0,
      creatorIpHash: hashIp('1.2.3.4'),
      isCustomAlias: false,
    };

    it('returns the link when the token matches', async () => {
      repo.getByCode.mockResolvedValue(item);
      await expect(service.getAuthorizedLink('abc123', FIXED_TOKEN)).resolves.toEqual(item);
    });

    it('throws NOT_FOUND (404) when the code does not exist', async () => {
      repo.getByCode.mockResolvedValue(null);
      const err = await catchError(service.getAuthorizedLink('nope12', FIXED_TOKEN));
      expectAppError(err, 'NOT_FOUND', 404);
    });

    it('throws NOT_FOUND without a database read for an impossible code', async () => {
      const err = await catchError(service.getAuthorizedLink('favicon.ico', FIXED_TOKEN));
      expectAppError(err, 'NOT_FOUND', 404);
      expect(repo.getByCode).not.toHaveBeenCalled();
    });

    it('throws UNAUTHORIZED (401) for a wrong token', async () => {
      repo.getByCode.mockResolvedValue(item);
      const err = await catchError(service.getAuthorizedLink('abc123', 'wrong'));
      expectAppError(err, 'UNAUTHORIZED', 401);
    });

    it('rejects the stored hash used as if it were the token', async () => {
      repo.getByCode.mockResolvedValue(item);
      const err = await catchError(service.getAuthorizedLink('abc123', item.managementTokenHash));
      expectAppError(err, 'UNAUTHORIZED', 401);
    });
  });

  describe('token storage and verification contract (TASK-017)', () => {
    const item: LinkItem = {
      code: 'abc123',
      originalUrl: 'https://example.com/target',
      createdAt: '2024-12-01T00:00:00.000Z',
      managementTokenHash: hashToken(FIXED_TOKEN),
      clickCount: 0,
      creatorIpHash: hashIp('1.2.3.4'),
      isCustomAlias: false,
    };

    it('createLink stores only managementTokenHash; no field holds the raw token', async () => {
      await service.createLink({ url: 'https://example.com', creatorIp: '1.2.3.4' });
      const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
      expect(Object.keys(stored)).toContain('managementTokenHash');
      expect(Object.values(stored)).not.toContain(FIXED_TOKEN);
    });

    it('the stored hash is the SHA-256 of the token returned to the caller', async () => {
      const result = await service.createLink({ url: 'https://example.com', creatorIp: '1.2.3.4' });
      const stored = repo.create.mock.calls[0]?.[0] as LinkItem;
      expect(stored.managementTokenHash).toBe(hashToken(result.managementToken));
      expect(stored.managementTokenHash).toMatch(/^[0-9a-f]{64}$/);
    });

    it('getAuthorizedLink checks the token with verifyToken against the stored hash', async () => {
      repo.getByCode.mockResolvedValue(item);
      await service.getAuthorizedLink('abc123', FIXED_TOKEN);
      expect(mockedVerifyToken).toHaveBeenCalledWith(FIXED_TOKEN, item.managementTokenHash);
    });

    it('access is decided by verifyToken, not string equality', async () => {
      // Even the correct token is refused if verifyToken says no.
      mockedVerifyToken.mockReturnValue(false);
      repo.getByCode.mockResolvedValue(item);
      const err = await catchError(service.getAuthorizedLink('abc123', FIXED_TOKEN));
      expectAppError(err, 'UNAUTHORIZED', 401);
    });

    it('deleteLink goes through verifyToken before deleting', async () => {
      mockedVerifyToken.mockReturnValue(false);
      repo.getByCode.mockResolvedValue(item);
      await catchError(service.deleteLink('abc123', FIXED_TOKEN));
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });

  describe('incrementClickCount', () => {
    it('delegates to the repository', async () => {
      repo.incrementClickCount.mockResolvedValue(undefined);
      await service.incrementClickCount('abc123');
      expect(repo.incrementClickCount).toHaveBeenCalledWith('abc123');
    });

    it('propagates repository errors', async () => {
      repo.incrementClickCount.mockRejectedValue(new Error('boom'));
      await expect(service.incrementClickCount('abc123')).rejects.toThrow('boom');
    });
  });

  describe('deleteLink', () => {
    const item: LinkItem = {
      code: 'abc123',
      originalUrl: 'https://example.com/target',
      createdAt: '2024-12-01T00:00:00.000Z',
      managementTokenHash: hashToken(FIXED_TOKEN),
      clickCount: 0,
      creatorIpHash: hashIp('1.2.3.4'),
      isCustomAlias: false,
    };

    it('deletes the link when the token matches', async () => {
      repo.getByCode.mockResolvedValue(item);
      repo.delete.mockResolvedValue(undefined);
      await expect(service.deleteLink('abc123', FIXED_TOKEN)).resolves.toBeUndefined();
      expect(repo.delete).toHaveBeenCalledWith('abc123');
    });

    it('throws NOT_FOUND (404) when the code does not exist', async () => {
      repo.getByCode.mockResolvedValue(null);
      expectAppError(await catchError(service.deleteLink('nope', FIXED_TOKEN)), 'NOT_FOUND', 404);
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('throws UNAUTHORIZED (401) when the token is wrong', async () => {
      repo.getByCode.mockResolvedValue(item);
      const err = await catchError(service.deleteLink('abc123', 'wrong-token'));
      expectAppError(err, 'UNAUTHORIZED', 401);
    });

    it('does not delete when the token is wrong', async () => {
      repo.getByCode.mockResolvedValue(item);
      await catchError(service.deleteLink('abc123', 'wrong-token'));
      expect(repo.delete).not.toHaveBeenCalled();
    });

    it('rejects an empty token', async () => {
      repo.getByCode.mockResolvedValue(item);
      expectAppError(await catchError(service.deleteLink('abc123', '')), 'UNAUTHORIZED', 401);
    });

    it('rejects the stored hash used as if it were the token', async () => {
      repo.getByCode.mockResolvedValue(item);
      const err = await catchError(service.deleteLink('abc123', item.managementTokenHash));
      expectAppError(err, 'UNAUTHORIZED', 401);
      expect(repo.delete).not.toHaveBeenCalled();
    });
  });
});
