import { useState } from 'react';
import { toLocalInputValue } from '../../utils/date';

interface Props {
  value: string;
  onChange: (value: string) => void;
  /** Injected for tests; defaults to the current time. */
  now?: Date;
}

export function ExpiryPicker({ value, onChange, now }: Props) {
  // Computed once on mount so render stays pure.
  const [min] = useState(() => toLocalInputValue(now ?? new Date()));
  return (
    <div>
      <label htmlFor="expiry" className="block text-sm font-medium text-slate-700">
        Expires <span className="font-normal text-slate-400">(optional)</span>
      </label>
      <input
        id="expiry"
        type="datetime-local"
        min={min}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
      />
      <p className="mt-1 text-xs text-slate-500">In your local time. Leave empty to never expire.</p>
    </div>
  );
}
