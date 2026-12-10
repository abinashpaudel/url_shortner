import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { AnalyticsResponse } from '../../types/analytics';
import { shortReferrer } from '../../utils/referrer';
import { ChartCard, EmptyChart } from './ChartCard';

export function ReferrersChart({ data }: { data: AnalyticsResponse['topReferrers'] }) {
  const rows = data.map((d) => ({ ...d, label: shortReferrer(d.referrer) }));
  return (
    <ChartCard title="Top referrers">
      {rows.length === 0 ? (
        <EmptyChart />
      ) : (
        <div style={{ height: Math.max(160, rows.length * 36) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={rows} layout="vertical" margin={{ top: 0, right: 16, bottom: 0, left: 8 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
              <XAxis type="number" allowDecimals={false} tick={{ fontSize: 12 }} />
              <YAxis type="category" dataKey="label" width={130} tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="count" name="Clicks" fill="#6366f1" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}
