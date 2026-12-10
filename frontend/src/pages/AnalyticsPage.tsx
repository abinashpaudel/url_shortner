import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { ApiError } from '../api/client';
import { describeError } from '../api/errorMessages';
import { ClicksChart } from '../components/analytics/ClicksChart';
import { CountryTable } from '../components/analytics/CountryTable';
import { DeleteLink } from '../components/analytics/DeleteLink';
import { DevicePieChart } from '../components/analytics/DevicePieChart';
import { ReferrersChart } from '../components/analytics/ReferrersChart';
import { SummaryCards } from '../components/analytics/SummaryCards';
import { ErrorMessage } from '../components/shared/ErrorMessage';
import { LoadingSpinner } from '../components/shared/LoadingSpinner';
import { TokenGate } from '../components/shared/TokenGate';
import { CopyButton } from '../components/ResultCard/CopyButton';
import { useAnalytics } from '../hooks/useAnalytics';
import { formatDateTime } from '../utils/date';

function tokenFromState(state: unknown): string {
  if (typeof state === 'object' && state !== null && 'managementToken' in state) {
    const token = (state as { managementToken: unknown }).managementToken;
    if (typeof token === 'string') return token;
  }
  return '';
}

export function AnalyticsPage() {
  const { code = '' } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // The token arrives in router state from the result card, or is typed into the gate.
  // It lives only in this component's memory.
  const [token, setToken] = useState(() => tokenFromState(location.state));
  const [deleted, setDeleted] = useState(false);
  const query = useAnalytics(deleted ? '' : code, token);

  // Clear the token from the browser's history entry once read, so it is not kept there.
  useEffect(() => {
    if (tokenFromState(location.state)) {
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.pathname, location.state, navigate]);

  const error = query.error;
  const badToken = error instanceof ApiError && error.code === 'UNAUTHORIZED';
  const notFound =
    error instanceof ApiError && (error.code === 'NOT_FOUND' || error.code === 'HTTP_404');

  function submitToken(next: string) {
    queryClient.removeQueries({ queryKey: ['analytics', code] });
    setToken(next);
  }

  const shortUrl = `${window.location.origin}/${code}`;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">
          Analytics for <span className="font-mono text-indigo-600">{code}</span>
        </h1>
        <Link to="/" className="text-sm font-medium text-indigo-600 hover:underline">
          ← Shorten another link
        </Link>
      </div>

      {deleted ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-800">
          <p className="font-semibold">Link deleted</p>
          <p className="mt-1 text-sm">
            <span className="font-mono">{code}</span> no longer redirects.
          </p>
        </div>
      ) : notFound ? (
        <ErrorMessage title="Link not found" message={describeError(error)} />
      ) : !token || badToken ? (
        <TokenGate
          code={code}
          onSubmit={submitToken}
          {...(badToken && { error: 'Invalid token. Check it and try again.' })}
        />
      ) : query.isPending ? (
        <LoadingSpinner label="Loading analytics" />
      ) : query.isError ? (
        <ErrorMessage title="Could not load analytics" message={describeError(error)} />
      ) : (
        <>
          <section
            aria-label="Link details"
            className="space-y-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm"
          >
            <div className="flex flex-wrap items-center gap-2">
              <a
                href={shortUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="break-all font-mono text-indigo-700 hover:underline"
              >
                {shortUrl}
              </a>
              <CopyButton text={shortUrl} label="Copy link" />
              <button
                type="button"
                onClick={() => query.refetch()}
                disabled={query.isFetching}
                className="ml-auto rounded-md border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 disabled:opacity-50"
              >
                {query.isFetching ? 'Refreshing…' : 'Refresh'}
              </button>
            </div>
            <dl className="grid gap-1 text-sm sm:grid-cols-[8rem_1fr]">
              <dt className="text-slate-500">Destination</dt>
              <dd className="break-all">{query.data.originalUrl}</dd>
              <dt className="text-slate-500">Created</dt>
              <dd>{formatDateTime(query.data.createdAt)}</dd>
              <dt className="text-slate-500">Expires</dt>
              <dd>{query.data.expiresAt ? formatDateTime(query.data.expiresAt) : 'Never'}</dd>
            </dl>
          </section>

          <SummaryCards
            totalClicks={query.data.totalClicks}
            uniqueVisitors={query.data.uniqueVisitors}
          />
          <ClicksChart data={query.data.clicksByDay} />
          <div className="grid gap-6 lg:grid-cols-2">
            <ReferrersChart data={query.data.topReferrers} />
            <DevicePieChart data={query.data.deviceBreakdown} />
          </div>
          <CountryTable data={query.data.topCountries} />
          <DeleteLink
            code={code}
            managementToken={token}
            onDeleted={() => {
              queryClient.removeQueries({ queryKey: ['analytics', code] });
              setDeleted(true);
            }}
          />
        </>
      )}
    </div>
  );
}
