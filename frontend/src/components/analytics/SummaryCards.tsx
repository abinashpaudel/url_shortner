function Card({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-sm text-slate-500">{label}</p>
      <p className="mt-1 text-3xl font-bold tabular-nums">{value.toLocaleString()}</p>
    </div>
  );
}

export function SummaryCards({ totalClicks, uniqueVisitors }: { totalClicks: number; uniqueVisitors: number }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Card label="Total clicks" value={totalClicks} />
      <Card label="Unique visitors" value={uniqueVisitors} />
    </div>
  );
}
