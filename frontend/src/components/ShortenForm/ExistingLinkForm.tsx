import { useState, type FormEvent } from 'react';
import { useNavigate } from 'react-router';
import { extractCode } from '../../utils/code';

/** Lets someone reach the analytics page for a link they created earlier. */
export function ExistingLinkForm() {
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const navigate = useNavigate();

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const code = extractCode(value);
    if (!code) {
      setError('Enter a short link or its code, for example abc123.');
      return;
    }
    navigate(`/analytics/${encodeURIComponent(code)}`);
  }

  return (
    <form onSubmit={handleSubmit} aria-label="Find an existing link" className="space-y-2">
      <label htmlFor="existing" className="block text-sm font-medium text-slate-700">
        Already have a short link? See its analytics
      </label>
      <div className="flex gap-2">
        <input
          id="existing"
          type="text"
          placeholder="https://…/abc123 or abc123"
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setError('');
          }}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
        />
        <button
          type="submit"
          className="shrink-0 rounded-md border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Open
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
    </form>
  );
}
