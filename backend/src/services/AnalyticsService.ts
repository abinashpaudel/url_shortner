import { AnalyticsRepository, analyticsPk } from '../repositories/AnalyticsRepository';
import type {
  AggregatedAnalytics,
  AnalyticsEvent,
  DeviceType,
  RecordClickInput,
} from '../types/analytics';
import type { LinkItem } from '../types/link';
import { generateCode } from '../utils/codeGenerator';
import { hashIp } from '../utils/hashIp';
import { parseDevice } from '../utils/parseDevice';

const MAX_USER_AGENT_LENGTH = 512;
const TOP_N = 10;

/**
 * Reduces a Referer header to its origin ("https://twitter.com").
 * Full referrer URLs can carry personal data in their path or query string, and grouping by
 * origin is what the dashboard needs anyway. Anything unparseable or non-http(s) counts as direct.
 */
export function normalizeReferrer(raw: string): string {
  try {
    const url = new URL(raw);
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.origin : '';
  } catch {
    return '';
  }
}

/** Accepts only an ISO 3166-1 alpha-2 code; anything else becomes "". */
export function normalizeCountry(raw: string): string {
  const value = raw.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(value) ? value : '';
}

function countBy<T>(items: readonly T[], key: (item: T) => string): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    const k = key(item);
    counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return counts;
}

/** Highest count first; ties broken alphabetically so output is deterministic. */
function topEntries(counts: Map<string, number>, limit: number): Array<[string, number]> {
  return [...counts.entries()]
    .sort(([keyA, countA], [keyB, countB]) => countB - countA || keyA.localeCompare(keyB))
    .slice(0, limit);
}

/** Pure aggregation of click events into the dashboard response. */
export function aggregate(link: LinkItem, events: readonly AnalyticsEvent[]): AggregatedAnalytics {
  const deviceBreakdown: Record<DeviceType, number> = { mobile: 0, desktop: 0, tablet: 0, bot: 0 };
  for (const e of events) {
    if (e.deviceType in deviceBreakdown) deviceBreakdown[e.deviceType] += 1;
  }

  const clicksByDay = [...countBy(events, (e) => e.timestamp.slice(0, 10)).entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, count]) => ({ date, count }));

  return {
    code: link.code,
    originalUrl: link.originalUrl,
    createdAt: link.createdAt,
    ...(link.expiresAt !== undefined && {
      expiresAt: new Date(link.expiresAt * 1000).toISOString(),
    }),
    totalClicks: events.length,
    uniqueVisitors: new Set(events.map((e) => e.ipHash)).size,
    clicksByDay,
    topReferrers: topEntries(
      countBy(events, (e) => e.referrer || 'direct'),
      TOP_N,
    ).map(([referrer, count]) => ({ referrer, count })),
    deviceBreakdown,
    topCountries: topEntries(
      countBy(events, (e) => e.country || 'unknown'),
      TOP_N,
    ).map(([country, count]) => ({ country, count })),
  };
}

/** Records clicks and builds the analytics dashboard data. */
export class AnalyticsService {
  constructor(private readonly repository: AnalyticsRepository) {}

  /** Hashes, classifies and normalises one click, then stores it. Raw IPs never leave this method. */
  async recordClick(input: RecordClickInput): Promise<void> {
    const timestamp = new Date().toISOString();
    await this.repository.recordClick({
      pk: analyticsPk(input.code),
      sk: `CLICK#${timestamp}#${generateCode()}`,
      timestamp,
      ipHash: hashIp(input.ip),
      userAgent: input.userAgent.slice(0, MAX_USER_AGENT_LENGTH),
      deviceType: parseDevice(input.userAgent),
      referrer: normalizeReferrer(input.referrer),
      country: normalizeCountry(input.country),
    });
  }

  /**
   * Aggregates all clicks for a link at query time.
   * Fine at prototype volumes; a very popular link would need pre-aggregated counters.
   */
  async getAggregatedAnalytics(code: string, link: LinkItem): Promise<AggregatedAnalytics> {
    return aggregate(link, await this.repository.queryByCode(code));
  }
}
