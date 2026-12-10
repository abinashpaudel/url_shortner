import { useQuery } from '@tanstack/react-query';
import { getAnalytics } from '../api/analytics';

/** Fetches analytics once both the code and the token are known. Cached in memory only. */
export function useAnalytics(code: string, managementToken: string) {
  return useQuery({
    queryKey: ['analytics', code, managementToken],
    queryFn: ({ signal }) => getAnalytics(code, managementToken, signal),
    enabled: code.length > 0 && managementToken.length > 0,
  });
}
