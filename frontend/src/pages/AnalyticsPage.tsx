import { useParams } from 'react-router';

export function AnalyticsPage() {
  const { code } = useParams();
  return <h1 className="text-2xl font-bold">Analytics for {code}</h1>;
}
