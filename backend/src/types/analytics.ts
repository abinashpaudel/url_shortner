export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'bot';

/** A record in the `url-analytics` DynamoDB table: one item per click. */
export interface AnalyticsEvent {
  /** Partition key: "LINK#{code}". */
  pk: string;
  /** Sort key: "CLICK#{ISO 8601}#{6-char random}". The suffix keeps same-millisecond clicks distinct. */
  sk: string;
  /** ISO 8601 (UTC). Also the GSI sort key. */
  timestamp: string;
  /** SHA-256 of the visitor IP. Raw IPs are never stored. */
  ipHash: string;
  userAgent: string;
  deviceType: DeviceType;
  /** Origin of the referring page (e.g. "https://twitter.com"), or "" for direct traffic. */
  referrer: string;
  /** ISO 3166-1 alpha-2 code from CloudFront, or "" if unknown. */
  country: string;
}

/** Raw request data for one click, before hashing and normalisation. */
export interface RecordClickInput {
  code: string;
  ip: string;
  userAgent: string;
  referrer: string;
  country: string;
}

export interface AggregatedAnalytics {
  code: string;
  originalUrl: string;
  createdAt: string;
  expiresAt?: string;
  totalClicks: number;
  uniqueVisitors: number;
  /** Grouped by UTC date, ascending. */
  clicksByDay: Array<{ date: string; count: number }>;
  /** Top 10, descending. Direct traffic is reported as "direct". */
  topReferrers: Array<{ referrer: string; count: number }>;
  deviceBreakdown: Record<DeviceType, number>;
  /** Top 10, descending. Missing country is reported as "unknown". */
  topCountries: Array<{ country: string; count: number }>;
}
