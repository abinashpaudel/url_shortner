import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { useAnalytics } from '../../hooks/useAnalytics';
import { useCreateLink } from '../../hooks/useCreateLink';
import { useDeleteLink } from '../../hooks/useDeleteLink';
import { mockFetch } from '../fetchMock';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('useAnalytics', () => {
  it('does not fetch when the token is empty', () => {
    const { fn } = mockFetch();
    const { result } = renderHook(() => useAnalytics('abc123', ''), { wrapper });
    expect(result.current.fetchStatus).toBe('idle');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not fetch when the code is empty', () => {
    const { fn } = mockFetch();
    renderHook(() => useAnalytics('', 'tok'), { wrapper });
    expect(fn).not.toHaveBeenCalled();
  });

  it('fetches once both are present', async () => {
    mockFetch({ status: 200, body: { totalClicks: 7 } });
    const { result } = renderHook(() => useAnalytics('abc123', 'tok'), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toEqual({ totalClicks: 7 });
  });

  it('exposes the ApiError on failure', async () => {
    mockFetch({ status: 401, body: { error: 'UNAUTHORIZED', message: 'x' } });
    const { result } = renderHook(() => useAnalytics('abc123', 'bad'), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.error).toMatchObject({ code: 'UNAUTHORIZED' });
  });
});

describe('useCreateLink', () => {
  it('calls POST /api/links', async () => {
    const { calls } = mockFetch({ status: 201, body: { code: 'abc123' } });
    const { result } = renderHook(() => useCreateLink(), { wrapper });
    await act(() => result.current.mutateAsync({ url: 'https://example.com' }));
    expect(calls[0]).toMatchObject({ url: '/api/links', method: 'POST' });
  });
});

describe('useDeleteLink', () => {
  it('calls DELETE /api/links/{code} with the token', async () => {
    const { calls } = mockFetch({ status: 204 });
    const { result } = renderHook(() => useDeleteLink(), { wrapper });
    await act(() => result.current.mutateAsync({ code: 'abc123', managementToken: 'tok' }));
    expect(calls[0]).toMatchObject({ url: '/api/links/abc123', method: 'DELETE' });
    expect(calls[0]?.headers['x-management-token']).toBe('tok');
  });
});
