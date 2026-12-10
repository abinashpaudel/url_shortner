import type { ReactNode } from 'react';

export function ChartCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 className="mb-4 text-sm font-semibold text-slate-700">{title}</h3>
      {children}
    </section>
  );
}

export function EmptyChart({ message = 'No clicks yet' }: { message?: string }) {
  return <p className="py-10 text-center text-sm text-slate-400">{message}</p>;
}
