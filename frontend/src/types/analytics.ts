export type DeviceType = 'mobile' | 'tablet' | 'desktop' | 'bot';

/** Response from GET /api/links/{code}/analytics (SPECIFICATION.md 4.3). */
export interface AnalyticsResponse {
  code: string;
  originalUrl: string;
  createdAt: string;
  expiresAt?: string;
  totalClicks: number;
  uniqueVisitors: number;
  clicksByDay: Array<{ date: string; count: number }>;
  topReferrers: Array<{ referrer: string; count: number }>;
  deviceBreakdown: Record<DeviceType, number>;
  topCountries: Array<{ country: string; count: number }>;
}
