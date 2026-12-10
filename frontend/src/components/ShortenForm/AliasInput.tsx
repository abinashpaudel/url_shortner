export const MAX_ALIAS_LENGTH = 50;

interface Props {
  value: string;
  onChange: (value: string) => void;
}

export function AliasInput({ value, onChange }: Props) {
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <label htmlFor="alias" className="block text-sm font-medium text-slate-700">
          Custom alias <span className="font-normal text-slate-400">(optional)</span>
        </label>
        <span className="text-xs text-slate-400" aria-live="polite">
          {value.length}/{MAX_ALIAS_LENGTH}
        </span>
      </div>
      <input
        id="alias"
        type="text"
        autoComplete="off"
        maxLength={MAX_ALIAS_LENGTH}
        placeholder="my-campaign"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-describedby="alias-hint"
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      <p id="alias-hint" className="mt-1 text-xs text-slate-500">
        3–50 characters: letters, numbers, hyphens and underscores.
      </p>
    </div>
  );
}
