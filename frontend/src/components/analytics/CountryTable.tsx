import type { AnalyticsResponse } from '../../types/analytics';
import { ChartCard, EmptyChart } from './ChartCard';

const regionNames =
  typeof Intl !== 'undefined' && 'DisplayNames' in Intl
    ? new Intl.DisplayNames(undefined, { type: 'region' })
    : undefined;

function countryName(code: string): string {
  if (code === 'unknown') return 'Unknown';
  try {
    return regionNames?.of(code) ?? code;
  } catch {
    return code;
  }
}

export function CountryTable({ data }: { data: AnalyticsResponse['topCountries'] }) {
  const rows = [...data].sort((a, b) => b.count - a.count);
  const total = rows.reduce((sum, r) => sum + r.count, 0);

  return (
    <ChartCard title="Top countries">
      {rows.length === 0 ? (
        <EmptyChart />
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th scope="col" className="py-2 font-medium">Country</th>
              <th scope="col" className="py-2 text-right font-medium">Clicks</th>
              <th scope="col" className="py-2 text-right font-medium">Share</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.country} className="border-b border-slate-100 last:border-0">
                <td className="py-2">
                  {countryName(r.country)}
                  {r.country !== 'unknown' && <span className="ml-2 text-slate-400">{r.country}</span>}
                </td>
                <td className="py-2 text-right tabular-nums">{r.count.toLocaleString()}</td>
                <td className="py-2 text-right tabular-nums text-slate-500">
                  {total ? Math.round((r.count / total) * 100) : 0}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </ChartCard>
  );
}
