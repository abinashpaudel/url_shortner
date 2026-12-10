import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router';
import { Layout } from './components/shared/Layout';
import { LoadingSpinner } from './components/shared/LoadingSpinner';
import { HomePage } from './pages/HomePage';

// The dashboard pulls in the charting library; load it only when someone opens analytics,
// so the home page that most visitors see stays small.
const AnalyticsPage = lazy(() =>
  import('./pages/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })),
);

export default function App() {
  return (
    <Layout>
      <Suspense fallback={<LoadingSpinner />}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/index.html" element={<HomePage />} />
          <Route path="/analytics/:code" element={<AnalyticsPage />} />
          <Route path="*" element={<HomePage />} />
        </Routes>
      </Suspense>
    </Layout>
  );
}
