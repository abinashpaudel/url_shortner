import type { AnalyticsResponse } from '../types/analytics';
import { apiFetch } from './client';

export function getAnalytics(
  code: string,
  managementToken: string,
  signal?: AbortSignal,
): Promise<AnalyticsResponse> {
  return apiFetch<AnalyticsResponse>(`/api/links/${encodeURIComponent(code)}/analytics`, {
    managementToken,
    ...(signal && { signal }),
  });
}
