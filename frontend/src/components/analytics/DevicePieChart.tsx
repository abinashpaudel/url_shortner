import { Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { AnalyticsResponse, DeviceType } from '../../types/analytics';
import { ChartCard, EmptyChart } from './ChartCard';

const LABELS: Record<DeviceType, string> = {
  mobile: 'Mobile',
  desktop: 'Desktop',
  tablet: 'Tablet',
  bot: 'Bot',
};
const COLORS: Record<DeviceType, string> = {
  mobile: '#4f46e5',
  desktop: '#0ea5e9',
  tablet: '#10b981',
  bot: '#94a3b8',
};

export function DevicePieChart({ data }: { data: AnalyticsResponse['deviceBreakdown'] }) {
  const slices = (Object.keys(LABELS) as DeviceType[])
    .map((type) => ({ type, name: LABELS[type], value: data[type] ?? 0 }))
    .filter((s) => s.value > 0);

  return (
    <ChartCard title="Devices">
      {slices.length === 0 ? (
        <EmptyChart />
      ) : (
        <div className="h-64">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={slices} dataKey="value" nameKey="name" innerRadius="50%" outerRadius="80%">
                {slices.map((s) => (
                  <Cell key={s.type} fill={COLORS[s.type]} />
                ))}
              </Pie>
              <Tooltip />
              <Legend />
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </ChartCard>
  );
}
