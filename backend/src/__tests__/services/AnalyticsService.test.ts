import { AnalyticsRepository } from '../../repositories/AnalyticsRepository';
import {
  AnalyticsService,
  aggregate,
  normalizeCountry,
  normalizeReferrer,
} from '../../services/AnalyticsService';
import type { AnalyticsEvent, DeviceType } from '../../types/analytics';
import type { LinkItem } from '../../types/link';
import { generateCode } from '../../utils/codeGenerator';
import { hashIp } from '../../utils/hashIp';
import { parseDevice } from '../../utils/parseDevice';

jest.mock('../../utils/codeGenerator');
jest.mock('../../utils/parseDevice');

const mockedGenerateCode = generateCode as jest.MockedFunction<typeof generateCode>;
const mockedParseDevice = parseDevice as jest.MockedFunction<typeof parseDevice>;

const FIXED_NOW = new Date('2024-12-10T10:00:00.000Z');

const LINK: LinkItem = {
  code: 'abc123',
  originalUrl: 'https://example.com/target',
  createdAt: '2024-12-01T00:00:00.000Z',
  managementTokenHash: 'h'.repeat(64),
  clickCount: 0,
  creatorIpHash: 'c'.repeat(64),
  isCustomAlias: false,
};

function makeRepo(): jest.Mocked<AnalyticsRepository> {
  return {
    recordClick: jest.fn().mockResolvedValue(undefined),
    queryByCode: jest.fn().mockResolvedValue([]),
  } as unknown as jest.Mocked<AnalyticsRepository>;
}

let seq = 0;
function click(overrides: Partial<AnalyticsEvent> = {}): AnalyticsEvent {
  seq += 1;
  const timestamp = overrides.timestamp ?? '2024-12-10T10:00:00.000Z';
  return {
    pk: 'LINK#abc123',
    sk: `CLICK#${timestamp}#${String(seq).padStart(6, '0')}`,
    timestamp,
    ipHash: 'ip-1',
    userAgent: 'ua',
    deviceType: 'desktop',
    referrer: '',
    country: 'US',
    ...overrides,
  };
}

describe('normalizeReferrer', () => {
  it.each([
    ['https://twitter.com/user/status/123?ref=abc', 'https://twitter.com'],
    ['http://example.com:8080/path', 'http://example.com:8080'],
    ['https://www.google.com/', 'https://www.google.com'],
  ])('reduces %s to its origin %s', (raw, expected) => {
    expect(normalizeReferrer(raw)).toBe(expected);
  });

  it('drops path and query, which can carry personal data', () => {
    expect(normalizeReferrer('https://mail.example.com/inbox?email=me@x.com')).not.toContain(
      'me@x.com',
    );
  });

  it.each(['', 'not a url', 'android-app://com.slack', 'javascript:alert(1)', 'file:///etc'])(
    'returns "" (direct) for %p',
    (raw) => {
      expect(normalizeReferrer(raw)).toBe('');
    },
  );
});

describe('normalizeCountry', () => {
  it.each([
    ['US', 'US'],
    ['gb', 'GB'],
    [' de ', 'DE'],
  ])('accepts %p as %p', (raw, expected) => {
    expect(normalizeCountry(raw)).toBe(expected);
  });

  it.each(['', 'USA', 'U', '12', 'X1', '<script>'])('rejects %p', (raw) => {
    expect(normalizeCountry(raw)).toBe('');
  });
});

describe('AnalyticsService.recordClick', () => {
  let repo: jest.Mocked<AnalyticsRepository>;
  let service: AnalyticsService;
  const input = {
    code: 'abc123',
    ip: '203.0.113.9',
    userAgent: 'Mozilla/5.0 (iPhone)',
    referrer: 'https://twitter.com/some/path?q=1',
    country: 'US',
  };

  beforeEach(() => {
    jest.useFakeTimers().setSystemTime(FIXED_NOW);
    repo = makeRepo();
    service = new AnalyticsService(repo);
    mockedGenerateCode.mockReturnValue('xK9pQr');
    mockedParseDevice.mockReturnValue('mobile');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  function stored(): AnalyticsEvent {
    return repo.recordClick.mock.calls[0]?.[0] as AnalyticsEvent;
  }

  it('stores the expected event', async () => {
    await service.recordClick(input);
    expect(repo.recordClick).toHaveBeenCalledWith({
      pk: 'LINK#abc123',
      sk: 'CLICK#2024-12-10T10:00:00.000Z#xK9pQr',
      timestamp: '2024-12-10T10:00:00.000Z',
      ipHash: hashIp('203.0.113.9'),
      userAgent: 'Mozilla/5.0 (iPhone)',
      deviceType: 'mobile',
      referrer: 'https://twitter.com',
      country: 'US',
    });
  });

  it('stores the IP hash and never the raw IP', async () => {
    await service.recordClick(input);
    expect(stored().ipHash).toBe(hashIp('203.0.113.9'));
    expect(JSON.stringify(stored())).not.toContain('203.0.113.9');
  });

  it('classifies the device from the User-Agent', async () => {
    await service.recordClick(input);
    expect(mockedParseDevice).toHaveBeenCalledWith('Mozilla/5.0 (iPhone)');
    expect(stored().deviceType).toBe('mobile');
  });

  it('builds pk as LINK#{code}', async () => {
    await service.recordClick(input);
    expect(stored().pk).toBe('LINK#abc123');
  });

  it('builds sk as CLICK#{timestamp}#{random} so it sorts by time and stays unique', async () => {
    await service.recordClick(input);
    expect(stored().sk).toMatch(/^CLICK#2024-12-10T10:00:00\.000Z#[A-Za-z0-9]{6}$/);
    expect(mockedGenerateCode).toHaveBeenCalled();
  });

  it('stores the referrer as an origin only', async () => {
    await service.recordClick(input);
    expect(stored().referrer).toBe('https://twitter.com');
  });

  it('stores an empty referrer when none was sent', async () => {
    await service.recordClick({ ...input, referrer: '' });
    expect(stored().referrer).toBe('');
  });

  it('stores an empty country when none was sent', async () => {
    await service.recordClick({ ...input, country: '' });
    expect(stored().country).toBe('');
  });

  it('truncates very long User-Agents to 512 characters', async () => {
    await service.recordClick({ ...input, userAgent: 'x'.repeat(5000) });
    expect(stored().userAgent).toHaveLength(512);
  });

  it('propagates repository errors to the caller', async () => {
    repo.recordClick.mockRejectedValue(new Error('boom'));
    await expect(service.recordClick(input)).rejects.toThrow('boom');
  });
});

describe('aggregate', () => {
  describe('with ten fixture clicks', () => {
    const events: AnalyticsEvent[] = [
      click({
        timestamp: '2024-12-11T09:00:00.000Z',
        ipHash: 'ip-1',
        deviceType: 'mobile',
        referrer: 'https://twitter.com',
        country: 'US',
      }),
      click({
        timestamp: '2024-12-11T10:00:00.000Z',
        ipHash: 'ip-1',
        deviceType: 'mobile',
        referrer: 'https://twitter.com',
        country: 'US',
      }),
      click({
        timestamp: '2024-12-11T23:59:59.999Z',
        ipHash: 'ip-2',
        deviceType: 'desktop',
        referrer: '',
        country: 'GB',
      }),
      click({
        timestamp: '2024-12-10T00:00:00.000Z',
        ipHash: 'ip-3',
        deviceType: 'desktop',
        referrer: 'https://google.com',
        country: 'US',
      }),
      click({
        timestamp: '2024-12-10T12:00:00.000Z',
        ipHash: 'ip-3',
        deviceType: 'tablet',
        referrer: '',
        country: '',
      }),
      click({
        timestamp: '2024-12-12T08:00:00.000Z',
        ipHash: 'ip-4',
        deviceType: 'bot',
        referrer: 'https://twitter.com',
        country: 'DE',
      }),
      click({
        timestamp: '2024-12-12T08:30:00.000Z',
        ipHash: 'ip-5',
        deviceType: 'mobile',
        referrer: '',
        country: 'US',
      }),
      click({
        timestamp: '2024-12-12T09:00:00.000Z',
        ipHash: 'ip-1',
        deviceType: 'mobile',
        referrer: 'https://google.com',
        country: 'GB',
      }),
      click({
        timestamp: '2024-12-12T10:00:00.000Z',
        ipHash: 'ip-2',
        deviceType: 'desktop',
        referrer: 'https://twitter.com',
        country: 'US',
      }),
      click({
        timestamp: '2024-12-12T11:00:00.000Z',
        ipHash: 'ip-5',
        deviceType: 'mobile',
        referrer: '',
        country: 'FR',
      }),
    ];
    const result = aggregate(LINK, events);

    it('counts totalClicks', () => {
      expect(result.totalClicks).toBe(10);
    });

    it('counts uniqueVisitors as distinct IP hashes', () => {
      expect(result.uniqueVisitors).toBe(5);
    });

    it('groups clicksByDay by UTC date, ascending', () => {
      expect(result.clicksByDay).toEqual([
        { date: '2024-12-10', count: 2 },
        { date: '2024-12-11', count: 3 },
        { date: '2024-12-12', count: 5 },
      ]);
    });

    it('ranks referrers descending, with empty referrer reported as "direct"', () => {
      expect(result.topReferrers).toEqual([
        { referrer: 'direct', count: 4 },
        { referrer: 'https://twitter.com', count: 4 },
        { referrer: 'https://google.com', count: 2 },
      ]);
    });

    it('counts each device type', () => {
      expect(result.deviceBreakdown).toEqual({ mobile: 5, desktop: 3, tablet: 1, bot: 1 });
    });

    it('ranks countries descending, with empty country reported as "unknown"', () => {
      expect(result.topCountries).toEqual([
        { country: 'US', count: 5 },
        { country: 'GB', count: 2 },
        { country: 'DE', count: 1 },
        { country: 'FR', count: 1 },
        { country: 'unknown', count: 1 },
      ]);
    });

    it('copies link metadata', () => {
      expect(result).toMatchObject({
        code: 'abc123',
        originalUrl: 'https://example.com/target',
        createdAt: '2024-12-01T00:00:00.000Z',
      });
    });

    it('omits expiresAt when the link has no expiry', () => {
      expect(result).not.toHaveProperty('expiresAt');
    });

    it('never includes raw IPs or IP hashes in the output', () => {
      const json = JSON.stringify(result);
      expect(json).not.toContain('ip-1');
      expect(json).not.toContain('ipHash');
    });
  });

  it('converts expiresAt from epoch seconds to ISO 8601', () => {
    const result = aggregate({ ...LINK, expiresAt: 1893456000 }, []);
    expect(result.expiresAt).toBe('2030-01-01T00:00:00.000Z');
  });

  it('limits topReferrers and topCountries to 10 entries', () => {
    const events = Array.from({ length: 15 }, (_, i) =>
      click({
        referrer: `https://site${String(i).padStart(2, '0')}.com`,
        country: String.fromCharCode(65 + i) + 'Z',
      }),
    );
    const result = aggregate(LINK, events);
    expect(result.topReferrers).toHaveLength(10);
    expect(result.topCountries).toHaveLength(10);
  });

  it('puts the most frequent referrer first', () => {
    const events = [
      click({ referrer: 'https://a.com' }),
      click({ referrer: 'https://b.com' }),
      click({ referrer: 'https://b.com' }),
      click({ referrer: 'https://b.com' }),
      click({ referrer: 'https://a.com' }),
    ];
    expect(aggregate(LINK, events).topReferrers[0]).toEqual({
      referrer: 'https://b.com',
      count: 3,
    });
  });

  describe('edge cases', () => {
    it('returns zeroed analytics for no clicks', () => {
      expect(aggregate(LINK, [])).toEqual({
        code: 'abc123',
        originalUrl: 'https://example.com/target',
        createdAt: '2024-12-01T00:00:00.000Z',
        totalClicks: 0,
        uniqueVisitors: 0,
        clicksByDay: [],
        topReferrers: [],
        deviceBreakdown: { mobile: 0, desktop: 0, tablet: 0, bot: 0 },
        topCountries: [],
      });
    });

    it('keeps all four device keys even when only one type occurs', () => {
      const result = aggregate(LINK, [click({ deviceType: 'bot' })]);
      expect(Object.keys(result.deviceBreakdown).sort()).toEqual([
        'bot',
        'desktop',
        'mobile',
        'tablet',
      ]);
    });

    it('reports uniqueVisitors = 1 when every click is from the same IP', () => {
      const events = Array.from({ length: 5 }, () => click({ ipHash: 'same' }));
      expect(aggregate(LINK, events).uniqueVisitors).toBe(1);
    });

    it('produces a single clicksByDay entry when all clicks are on one day', () => {
      const events = [
        click({ timestamp: '2024-12-10T00:00:00.000Z' }),
        click({ timestamp: '2024-12-10T23:59:59.999Z' }),
      ];
      expect(aggregate(LINK, events).clicksByDay).toEqual([{ date: '2024-12-10', count: 2 }]);
    });

    it('ignores an unrecognised deviceType from older data instead of crashing', () => {
      const legacy = click({ deviceType: 'console' as DeviceType });
      const result = aggregate(LINK, [legacy, click({ deviceType: 'mobile' })]);
      expect(result.deviceBreakdown).toEqual({ mobile: 1, desktop: 0, tablet: 0, bot: 0 });
      expect(result.totalClicks).toBe(2);
    });
  });
});

describe('AnalyticsService.getAggregatedAnalytics', () => {
  it('queries the repository by code and aggregates the result', async () => {
    const repo = makeRepo();
    repo.queryByCode.mockResolvedValue([click(), click({ ipHash: 'ip-2' })]);
    const result = await new AnalyticsService(repo).getAggregatedAnalytics('abc123', LINK);
    expect(repo.queryByCode).toHaveBeenCalledWith('abc123');
    expect(result.totalClicks).toBe(2);
    expect(result.uniqueVisitors).toBe(2);
  });

  it('propagates repository errors', async () => {
    const repo = makeRepo();
    repo.queryByCode.mockRejectedValue(new Error('boom'));
    await expect(new AnalyticsService(repo).getAggregatedAnalytics('abc123', LINK)).rejects.toThrow(
      'boom',
    );
  });
});
