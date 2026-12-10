import { CopyButton } from './CopyButton';

/** Shows the one-time management token. It is never written to the URL or to storage. */
export function TokenDisplay({ token }: { token: string }) {
  return (
    <div className="rounded-lg border border-amber-300 bg-amber-50 p-4">
      <p className="text-sm font-semibold text-amber-900">
        ⚠️ Save this management token. It will not be shown again.
      </p>
      <p className="mt-1 text-sm text-amber-800">
        You need it to view this link&apos;s analytics or delete the link. Anyone who has it can do
        both.
      </p>
      <div className="mt-3 flex gap-2">
        <label htmlFor="management-token" className="sr-only">
          Management token
        </label>
        <input
          id="management-token"
          readOnly
          value={token}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-md border border-amber-300 bg-white px-3 py-2 font-mono text-sm text-slate-800"
        />
        <CopyButton text={token} label="Copy token" />
      </div>
    </div>
  );
}
