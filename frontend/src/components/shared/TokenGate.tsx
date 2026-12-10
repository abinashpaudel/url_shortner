import { useState, type FormEvent } from 'react';

interface Props {
  code: string;
  onSubmit: (token: string) => void;
  error?: string;
}

/** Asks for the management token. type="password" keeps it off screen and out of autofill. */
export function TokenGate({ code, onSubmit, error }: Props) {
  const [value, setValue] = useState('');

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (value.trim()) onSubmit(value.trim());
  }

  return (
    <form
      onSubmit={handleSubmit}
      aria-label="Enter management token"
      className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 shadow-sm"
    >
      <div>
        <h2 className="text-lg font-semibold">Enter the management token</h2>
        <p className="mt-1 text-sm text-slate-600">
          Analytics for <span className="font-mono">{code}</span> are private. Paste the token you
          saved when you created the link.
        </p>
      </div>
      <div>
        <label htmlFor="token" className="block text-sm font-medium text-slate-700">
          Management token
        </label>
        <input
          id="token"
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          aria-invalid={Boolean(error)}
          className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        {error && (
          <p role="alert" className="mt-1 text-sm text-red-600">
            {error}
          </p>
        )}
      </div>
      <button
        type="submit"
        disabled={!value.trim()}
        className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
      >
        View analytics
      </button>
    </form>
  );
}
