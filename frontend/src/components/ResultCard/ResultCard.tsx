import { useNavigate } from 'react-router';
import type { CreateLinkResponse } from '../../types/link';
import { formatDateTime } from '../../utils/date';
import { CopyButton } from './CopyButton';
import { TokenDisplay } from './TokenDisplay';

interface Props {
  link: CreateLinkResponse;
  onReset: () => void;
}

export function ResultCard({ link, onReset }: Props) {
  const navigate = useNavigate();

  return (
    <section
      aria-label="Your short link"
      className="space-y-5 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-lg font-semibold">Your short link is ready</h2>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <a
            href={link.shortUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="break-all rounded-md bg-indigo-50 px-3 py-2 font-mono text-indigo-700 hover:underline"
          >
            {link.shortUrl}
          </a>
          <CopyButton text={link.shortUrl} label="Copy link" />
        </div>
      </div>

      <TokenDisplay token={link.managementToken} />

      <dl className="grid gap-2 text-sm sm:grid-cols-[8rem_1fr]">
        <dt className="text-slate-500">Destination</dt>
        <dd className="break-all">{link.originalUrl}</dd>
        <dt className="text-slate-500">Created</dt>
        <dd>{formatDateTime(link.createdAt)}</dd>
        <dt className="text-slate-500">Expires</dt>
        <dd>{link.expiresAt ? formatDateTime(link.expiresAt) : 'Never'}</dd>
      </dl>

      <div className="flex flex-wrap gap-3">
        <button
          type="button"
          // The token travels in router state, not the URL, so it stays out of history and logs.
          onClick={() =>
            navigate(`/analytics/${encodeURIComponent(link.code)}`, {
              state: { managementToken: link.managementToken },
            })
          }
          className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2"
        >
          View analytics
        </button>
        <button
          type="button"
          onClick={onReset}
          className="rounded-md border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Shorten another link
        </button>
      </div>
    </section>
  );
}
