import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import App from '../App';

function renderAt(path: string) {
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('App routing', () => {
  it('renders the home page at /', () => {
    renderAt('/');
    expect(screen.getByRole('heading', { name: /shorten a link/i })).toBeInTheDocument();
  });

  it('renders the home page at /index.html (CloudFront default root object)', () => {
    renderAt('/index.html');
    expect(screen.getByRole('heading', { name: /shorten a link/i })).toBeInTheDocument();
  });

  it('renders the analytics page at /analytics/:code (lazy-loaded)', async () => {
    renderAt('/analytics/abc123');
    expect(await screen.findByRole('heading', { name: /analytics for abc123/i })).toBeInTheDocument();
  });

  it('shows the app header on every page', () => {
    renderAt('/analytics/abc123');
    expect(screen.getByRole('link', { name: /shortly/i })).toHaveAttribute('href', '/');
  });
});
