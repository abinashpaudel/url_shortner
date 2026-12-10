// =============================================================================================
// SECURITY TEST SUITE (TASK-019)
//
// Runs the real HTTP app, middleware, services and validation. Only DynamoDB is replaced, by an
// in-memory fake, so these tests can inspect exactly what would be persisted.
// Every test name cites a threat ID from docs/THREAT_MODEL.md.
//
// Run on its own with: npm run test:security
// =============================================================================================
import crypto from 'crypto';
import type { Hono } from 'hono';
import { createApp } from '../../app';
import { LinkAlreadyExistsError, type LinkRepository } from '../../repositories/LinkRepository';
import type { AnalyticsRepository } from '../../repositories/AnalyticsRepository';
import { AnalyticsService } from '../../services/AnalyticsService';
import { LinkService } from '../../services/LinkService';
import { RESERVED_ALIASES } from '../../services/ValidationService';
import type { AnalyticsEvent } from '../../types/analytics';
import type { AppEnv } from '../../types/hono';
import type { LinkItem } from '../../types/link';
import { hashIp } from '../../utils/hashIp';
import { generateToken, hashToken, verifyToken } from '../../utils/tokenGenerator';

// ---------------------------------------------------------------------------------------------
// In-memory stand-ins for DynamoDB
// ---------------------------------------------------------------------------------------------
class FakeLinkRepository {
  readonly items = new Map<string, LinkItem>();
  failWith: Error | null = null;

  private check(): void {
    if (this.failWith) throw this.failWith;
  }
  async getByCode(code: string): Promise<LinkItem | null> {
    this.check();
    return this.items.get(code) ?? null;
  }
  async create(item: LinkItem): Promise<void> {
    this.check();
    if (this.items.has(item.code)) throw new LinkAlreadyExistsError(item.code);
    this.items.set(item.code, { ...item });
  }
  async delete(code: string): Promise<void> {
    this.check();
    this.items.delete(code);
  }
  async incrementClickCount(code: string): Promise<void> {
    const item = this.items.get(code);
    if (item) item.clickCount += 1;
  }
}

class FakeAnalyticsRepository {
  readonly events: AnalyticsEvent[] = [];
  async recordClick(event: AnalyticsEvent): Promise<void> {
    this.events.push({ ...event });
  }
  async queryByCode(code: string): Promise<AnalyticsEvent[]> {
    return this.events.filter((e) => e.pk === `LINK#${code}`);
  }
}

// ---------------------------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------------------------
const BASE_URL = 'https://sho.rt';
const CREATOR_IP = '203.0.113.77';
const VISITOR_IP = '198.51.100.23';

let links: FakeLinkRepository;
let analytics: FakeAnalyticsRepository;
let app: Hono<AppEnv>;
let logSpy: jest.SpyInstance;

beforeEach(() => {
  links = new FakeLinkRepository();
  analytics = new FakeAnalyticsRepository();
  app = createApp({
    linkService: new LinkService(links as unknown as LinkRepository, BASE_URL),
    analyticsService: new AnalyticsService(analytics as unknown as AnalyticsRepository),
    baseUrl: BASE_URL,
  });
  logSpy = jest.spyOn(console, 'log').mockImplementation(() => undefined);
});

interface Created {
  code: string;
  shortUrl: string;
  managementToken: string;
}

async function create(body: Record<string, unknown>): Promise<Response> {
  return app.request('/api/links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': CREATOR_IP },
    body: JSON.stringify(body),
  });
}

async function createOk(url = 'https://example.com/page', extra = {}): Promise<Created> {
  const res = await create({ url, ...extra });
  expect(res.status).toBe(201);
  return (await res.json()) as Created;
}

async function visit(code: string): Promise<Response> {
  return app.request(`/${code}`, {
    headers: { 'X-Forwarded-For': VISITOR_IP, 'User-Agent': 'Mozilla/5.0 (Macintosh)' },
  });
}

function everythingPersisted(): string {
  return JSON.stringify({ links: [...links.items.values()], events: analytics.events });
}

function everythingLogged(): string {
  return logSpy.mock.calls.map((c) => String(c[0])).join('\n');
}

async function expectRejectedAndNotStored(url: string): Promise<void> {
  const res = await create({ url });
  expect(res.status).toBe(400);
  expect(((await res.json()) as { error: string }).error).toBe('INVALID_URL');
  expect(links.items.size).toBe(0);
}

// =============================================================================================
describe('[TM-002] Open redirect: scheme injection', () => {
  it.each([
    ['[TM-002] rejects javascript:', 'javascript:alert(document.cookie)'],
    ['[TM-002] rejects JAVASCRIPT: (case variation)', 'JAVASCRIPT:alert(1)'],
    ['[TM-002] rejects data:', 'data:text/html,<script>alert(1)</script>'],
    ['[TM-002] rejects file:', 'file:///etc/passwd'],
    ['[TM-002] rejects vbscript:', 'vbscript:msgbox(1)'],
    ['[TM-002] rejects ftp:', 'ftp://example.com/file'],
  ])('%s and stores nothing', async (_name, url) => {
    await expectRejectedAndNotStored(url);
  });

  it('[TM-002] accepts https:', async () => {
    await createOk('https://example.com');
  });

  it('[TM-002] accepts http:', async () => {
    await createOk('http://example.com');
  });

  it('[TM-002] rejects credential-based phishing (https://google.com@evil.com)', async () => {
    await expectRejectedAndNotStored('https://google.com@evil.com/login');
  });

  it('[TM-002] rejects a link to the shortener itself (hidden destinations, redirect loops)', async () => {
    await expectRejectedAndNotStored(`${BASE_URL}/abc123`);
  });

  it('[TM-002] rejects a self-link when the service host comes from CloudFront', async () => {
    const derived = createApp({
      linkService: new LinkService(links as unknown as LinkRepository, 'http://unused.invalid'),
      analyticsService: new AnalyticsService(analytics as unknown as AnalyticsRepository),
    });
    const res = await derived.request('/api/links', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-Host': 'd123.cloudfront.net' },
      body: JSON.stringify({ url: 'https://d123.cloudfront.net/abc123' }),
    });
    expect(res.status).toBe(400);
    expect(links.items.size).toBe(0);
  });

  it('[TM-002] rejects CR/LF so a stored URL cannot inject response headers', async () => {
    await expectRejectedAndNotStored('https://example.com/\r\nSet-Cookie: session=evil');
  });

  it('[TM-002] redirects only to the normalised, printable-ASCII form of the stored URL', async () => {
    const { code } = await createOk('https://例え.jp/パス?q=a b');
    const res = await visit(code);
    expect(res.headers.get('Location')).toBe('https://xn--r8jz45g.jp/%E3%83%91%E3%82%B9?q=a%20b');
    expect(res.headers.get('Location')).toMatch(/^[\x21-\x7e]+$/);
  });
});

// =============================================================================================
describe('[TM-005, TM-006] SSRF and internal-network redirects', () => {
  it.each([
    ['[TM-005] rejects the AWS IMDS endpoint', 'http://169.254.169.254'],
    [
      '[TM-005] rejects the full IMDS credentials URL',
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
    ],
    ['[TM-005] rejects IMDS written in hex', 'http://0xa9fea9fe/'],
    ['[TM-005] rejects IMDS over IPv6', 'http://[fd00:ec2::254]/'],
    ['[TM-006] rejects 127.0.0.1 (loopback)', 'http://127.0.0.1'],
    ['[TM-006] rejects loopback written in decimal', 'http://2130706433'],
    ['[TM-006] rejects 10.0.0.1 (RFC1918)', 'http://10.0.0.1'],
    ['[TM-006] rejects 172.16.0.1 (RFC1918)', 'http://172.16.0.1'],
    ['[TM-006] rejects 192.168.1.1 (RFC1918)', 'http://192.168.1.1/admin'],
    ['[TM-006] rejects 100.64.0.1 (carrier-grade NAT)', 'http://100.64.0.1'],
    ['[TM-006] rejects 0.0.0.0', 'http://0.0.0.0'],
    ['[TM-006] rejects localhost', 'http://localhost:3000'],
    ['[TM-006] rejects IPv4-mapped IPv6 loopback', 'http://[::ffff:127.0.0.1]'],
  ])('%s', async (_name, url) => {
    await expectRejectedAndNotStored(url);
  });

  it('[TM-006] accepts a public IP (8.8.8.8)', async () => {
    await createOk('http://8.8.8.8');
  });
});

// =============================================================================================
describe('[TM-007] Alias injection and reserved routes', () => {
  async function aliasError(customAlias: string): Promise<string> {
    const res = await create({ url: 'https://example.com', customAlias });
    expect(res.status).toBe(400);
    return ((await res.json()) as { error: string }).error;
  }

  it.each([
    ['[TM-007] rejects path traversal', '../admin'],
    ['[TM-007] rejects a null byte', 'abc\u0000def'],
    ['[TM-007] rejects HTML/XSS', '<script>'],
    ['[TM-007] rejects SQL-like characters', "' OR 1=1--"],
    ['[TM-007] rejects URL-encoded slashes', '%2F%2Fapi'],
    ['[TM-007] rejects slashes', 'api/links'],
  ])('%s', async (_name, alias) => {
    expect(await aliasError(alias)).toBe('INVALID_ALIAS');
    expect(links.items.size).toBe(0);
  });

  it('[TM-007] blocks every reserved alias, in any letter case', async () => {
    for (const word of RESERVED_ALIASES) {
      expect(await aliasError(word)).toBe('ALIAS_RESERVED');
      expect(await aliasError(word.toUpperCase())).toBe('ALIAS_RESERVED');
    }
    expect(links.items.size).toBe(0);
  });

  it('[TM-007] a link cannot shadow /health', async () => {
    const res = await app.request('/health');
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok' });
  });
});

// =============================================================================================
describe('[TM-004, TM-008] Management token', () => {
  it('[TM-004] issues a UUID v4 token (122 bits of entropy)', async () => {
    const { managementToken } = await createOk();
    expect(managementToken).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('[TM-008] persists only the SHA-256 hash, never the raw token', async () => {
    const { code, managementToken } = await createOk();
    const stored = links.items.get(code);
    expect(stored?.managementTokenHash).toBe(hashToken(managementToken));
    expect(everythingPersisted()).not.toContain(managementToken);
  });

  it('[TM-004] verifyToken accepts the right token and rejects wrong or empty ones', () => {
    const token = generateToken();
    const hash = hashToken(token);
    expect(verifyToken(token, hash)).toBe(true);
    expect(verifyToken(generateToken(), hash)).toBe(false);
    expect(verifyToken('', hash)).toBe(false);
    expect(verifyToken(hash, hash)).toBe(false);
  });

  it('[TM-004] compares tokens in constant time (crypto.timingSafeEqual)', async () => {
    const spy = jest.spyOn(crypto, 'timingSafeEqual');
    const { code, managementToken } = await createOk();
    await app.request(`/api/links/${code}/analytics`, {
      headers: { 'x-management-token': managementToken },
    });
    expect(spy).toHaveBeenCalled();
  });

  it('[TM-004] a wrong token cannot delete a link', async () => {
    const { code } = await createOk();
    const res = await app.request(`/api/links/${code}`, {
      method: 'DELETE',
      headers: { 'x-management-token': generateToken() },
    });
    expect(res.status).toBe(401);
    expect(links.items.has(code)).toBe(true);
  });

  it("[TM-004] one link's token cannot read another link's analytics or delete it", async () => {
    const a = await createOk('https://a.example.com');
    const b = await createOk('https://b.example.com');
    const read = await app.request(`/api/links/${b.code}/analytics`, {
      headers: { 'x-management-token': a.managementToken },
    });
    const del = await app.request(`/api/links/${b.code}`, {
      method: 'DELETE',
      headers: { 'x-management-token': a.managementToken },
    });
    expect(read.status).toBe(401);
    expect(del.status).toBe(401);
    expect(links.items.has(b.code)).toBe(true);
  });

  it('[TM-004] the right token deletes the link', async () => {
    const { code, managementToken } = await createOk();
    const res = await app.request(`/api/links/${code}`, {
      method: 'DELETE',
      headers: { 'x-management-token': managementToken },
    });
    expect(res.status).toBe(204);
    expect(links.items.has(code)).toBe(false);
  });

  it('[I6] the token is never placed in a URL', async () => {
    const created = await createOk();
    expect(created.shortUrl).not.toContain(created.managementToken);
  });

  it('[I6] the response that carries the token is marked no-store', async () => {
    const res = await create({ url: 'https://example.com' });
    expect(res.headers.get('Cache-Control')).toBe('no-store');
  });

  it('[I6] tokens are never written to the logs, on success or failure', async () => {
    const { code, managementToken } = await createOk();
    await app.request(`/api/links/${code}/analytics`, {
      headers: { 'x-management-token': managementToken },
    });
    await app.request(`/api/links/${code}`, {
      method: 'DELETE',
      headers: { 'x-management-token': 'WRONG-TOKEN-SENTINEL' },
    });
    expect(everythingLogged()).not.toContain(managementToken);
    expect(everythingLogged()).not.toContain('WRONG-TOKEN-SENTINEL');
  });
});

// =============================================================================================
describe('[I3] Error responses do not leak internals', () => {
  const SECRET =
    'arn:aws:dynamodb:us-west-2:123456789012:table/url-links ProvisionedThroughputExceeded';

  beforeEach(() => {
    links.failWith = new Error(SECRET);
  });

  it('[I3] an internal failure returns an opaque 500', async () => {
    const res = await visit('abc123');
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({
      error: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred.',
      requestId: res.headers.get('X-Request-ID'),
    });
  });

  it('[I3] the DynamoDB error message and ARN never reach the client', async () => {
    const text = await (await create({ url: 'https://example.com' })).text();
    expect(text).not.toContain('arn:aws');
    expect(text).not.toContain('ProvisionedThroughputExceeded');
  });

  it('[I3] no stack trace or file path is returned', async () => {
    const text = await (await visit('abc123')).text();
    expect(text).not.toMatch(/\bat\s/);
    expect(text).not.toContain('.ts:');
    expect(text).not.toContain('node_modules');
  });

  it('[I3] the full error is still logged for investigation, with the same requestId', async () => {
    const res = await visit('abc123');
    const line = logSpy.mock.calls
      .map((c) => JSON.parse(String(c[0])) as Record<string, string>)
      .find((l) => l.event === 'unhandled_error');
    expect(line?.errorMessage).toContain('ProvisionedThroughputExceeded');
    expect(line?.requestId).toBe(res.headers.get('X-Request-ID'));
  });

  it('[I3] client errors also use the { error, message, requestId } envelope only', async () => {
    links.failWith = null;
    const res = await create({ url: 'javascript:alert(1)' });
    expect(Object.keys((await res.json()) as object).sort()).toEqual([
      'error',
      'message',
      'requestId',
    ]);
  });
});

// =============================================================================================
describe('[TM-008] No raw personal data is stored', () => {
  it('[TM-008] hashIp returns a 64-character hex digest that differs from the input', () => {
    expect(hashIp(VISITOR_IP)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashIp(VISITOR_IP)).not.toBe(VISITOR_IP);
  });

  it('[TM-008] hashIp is deterministic and distinguishes different IPs', () => {
    expect(hashIp(VISITOR_IP)).toBe(hashIp(VISITOR_IP));
    expect(hashIp(VISITOR_IP)).not.toBe(hashIp(CREATOR_IP));
  });

  it('[TM-008] neither the creator IP nor the visitor IP appears in any stored item', async () => {
    const { code } = await createOk();
    await visit(code);
    expect(analytics.events).toHaveLength(1);
    const persisted = everythingPersisted();
    expect(persisted).not.toContain(CREATOR_IP);
    expect(persisted).not.toContain(VISITOR_IP);
  });

  it('[TM-008] referrer paths and query strings are not stored', async () => {
    const { code } = await createOk();
    await app.request(`/${code}`, {
      headers: { Referer: 'https://mail.example.com/inbox?user=alice@example.com' },
    });
    expect(analytics.events[0]?.referrer).toBe('https://mail.example.com');
    expect(everythingPersisted()).not.toContain('alice@example.com');
  });

  it('[TM-008] the analytics response exposes no IP hashes', async () => {
    const { code, managementToken } = await createOk();
    await visit(code);
    const res = await app.request(`/api/links/${code}/analytics`, {
      headers: { 'x-management-token': managementToken },
    });
    const text = await res.text();
    expect(text).not.toContain(hashIp(VISITOR_IP));
    expect(text).not.toContain('ipHash');
  });
});

// =============================================================================================
describe('[TM-001] Code enumeration', () => {
  it('[TM-001] random codes are 6 characters from [A-Za-z0-9]', async () => {
    const { code } = await createOk();
    expect(code).toMatch(/^[A-Za-z0-9]{6}$/);
  });

  it('[TM-001] consecutive codes are unrelated, not sequential', async () => {
    const codes = await Promise.all(Array.from({ length: 20 }, () => createOk()));
    expect(new Set(codes.map((c) => c.code)).size).toBe(20);
    const sorted = codes.map((c) => c.code);
    expect(sorted).not.toEqual([...sorted].sort());
  });

  it('[TM-001] there is no endpoint that lists links', async () => {
    await createOk();
    const res = await app.request('/api/links');
    expect(res.status).toBe(404);
  });
});

// =============================================================================================
describe('[TM-010, TM-011] Analytics integrity and attribution', () => {
  it('[TM-010] repeated clicks from one IP count as one unique visitor', async () => {
    const { code, managementToken } = await createOk();
    for (let i = 0; i < 5; i++) await visit(code);
    const res = await app.request(`/api/links/${code}/analytics`, {
      headers: { 'x-management-token': managementToken },
    });
    expect(await res.json()).toMatchObject({ totalClicks: 5, uniqueVisitors: 1 });
  });

  it('[TM-011] every link records a hash of its creator IP for abuse reports', async () => {
    const { code } = await createOk();
    expect(links.items.get(code)?.creatorIpHash).toBe(hashIp(CREATOR_IP));
  });

  it('[TM-011] every response carries a request ID that matches the log lines', async () => {
    const res = await visit('nope12');
    const id = res.headers.get('X-Request-ID');
    expect(id).toBeTruthy();
    expect(everythingLogged()).toContain(`"requestId":"${id}"`);
  });
});
