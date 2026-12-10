interface Props {
  value: string;
  onChange: (value: string) => void;
  error?: string;
}

export function UrlInput({ value, onChange, error }: Props) {
  return (
    <div>
      <label htmlFor="url" className="block text-sm font-medium text-slate-700">
        Long URL
      </label>
      <input
        id="url"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="https://example.com/a/very/long/link"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? 'url-error' : undefined}
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 aria-invalid:border-red-400"
      />
      {error && (
        <p id="url-error" className="mt-1 text-sm text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}
