import { useState, type FormEvent } from 'react';
import { describeError } from '../../api/errorMessages';
import { useCreateLink } from '../../hooks/useCreateLink';
import type { CreateLinkRequest, CreateLinkResponse } from '../../types/link';
import { localInputToIso } from '../../utils/date';
import { ErrorMessage } from '../shared/ErrorMessage';
import { AliasInput } from './AliasInput';
import { ExpiryPicker } from './ExpiryPicker';
import { UrlInput } from './UrlInput';

/** Quick client-side check for obvious mistakes; the API does the real validation. */
function urlProblem(value: string): string | undefined {
  if (!/^https?:\/\//i.test(value.trim())) return 'Enter a URL that starts with http:// or https://';
  return undefined;
}

export function ShortenForm({ onCreated }: { onCreated: (link: CreateLinkResponse) => void }) {
  const [url, setUrl] = useState('');
  const [alias, setAlias] = useState('');
  const [expiry, setExpiry] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const mutation = useCreateLink();

  const problem = url ? urlProblem(url) : undefined;
  const showProblem = Boolean(problem) && (submitted || url.length > 8);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setSubmitted(true);
    if (!url || problem) return;

    const expiresAt = localInputToIso(expiry);
    const request: CreateLinkRequest = {
      url: url.trim(),
      ...(alias.trim() && { customAlias: alias.trim() }),
      ...(expiresAt && { expiresAt }),
    };
    try {
      const link = await mutation.mutateAsync(request);
      setUrl('');
      setAlias('');
      setExpiry('');
      setSubmitted(false);
      onCreated(link);
    } catch {
      // Shown below from mutation.error.
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-label="Shorten a URL"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <UrlInput value={url} onChange={setUrl} {...(showProblem && { error: problem })} />
      <div className="grid gap-4 sm:grid-cols-2">
        <AliasInput value={alias} onChange={setAlias} />
        <ExpiryPicker value={expiry} onChange={setExpiry} />
      </div>

      {mutation.isError && (
        <ErrorMessage title="Could not shorten that link" message={describeError(mutation.error)} />
      )}

      <button
        type="submit"
        disabled={!url || mutation.isPending}
        className="w-full rounded-md bg-indigo-600 px-4 py-2.5 font-semibold text-white hover:bg-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {mutation.isPending ? 'Shortening…' : 'Shorten'}
      </button>
    </form>
  );
}
