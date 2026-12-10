import { useState } from 'react';
import { ResultCard } from '../components/ResultCard/ResultCard';
import { ExistingLinkForm } from '../components/ShortenForm/ExistingLinkForm';
import { ShortenForm } from '../components/ShortenForm/ShortenForm';
import type { CreateLinkResponse } from '../types/link';

export function HomePage() {
  const [created, setCreated] = useState<CreateLinkResponse | null>(null);

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Shorten a link</h1>
        <p className="mt-2 text-slate-600">
          Paste a long URL to get a short one. Optionally pick your own alias or an expiry date,
          then track clicks by day, referrer, device and country.
        </p>
      </div>

      {created ? (
        <ResultCard link={created} onReset={() => setCreated(null)} />
      ) : (
        <ShortenForm onCreated={setCreated} />
      )}

      <div className="rounded-xl border border-dashed border-slate-300 p-5">
        <ExistingLinkForm />
      </div>
    </div>
  );
}
