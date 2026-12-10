import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AnalyticsPage } from '../../pages/AnalyticsPage';
import type { AnalyticsResponse } from '../../types/analytics';
import { mockFetch } from '../fetchMock';
import { renderWithProviders } from '../renderWithProviders';

const TOKEN = '550e8400-e29b-41d4-a716-446655440000';

const DATA: AnalyticsResponse = {
  code: 'abc123',
  originalUrl: 'https://example.com/target',
  createdAt: '2026-12-01T10:00:00.000Z',
  totalClicks: 42,
  uniqueVisitors: 17,
  clicksByDay: [
    { date: '2026-12-09', count: 12 },
    { date: '2026-12-10', count: 30 },
  ],
  topReferrers: [
    { referrer: 'https://twitter.com', count: 25 },
    { referrer: 'direct', count: 17 },
  ],
  deviceBreakdown: { mobile: 20, desktop: 18, tablet: 3, bot: 1 },
  topCountries: [
    { country: 'GB', count: 10 },
    { country: 'US', count: 30 },
    { country: 'unknown', count: 2 },
  ],
};

function renderPage(state?: unknown) {
  return renderWithProviders(<AnalyticsPage />, {
    path: '/analytics/abc123',
    route: '/analytics/:code',
    state,
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('AnalyticsPage', () => {
  describe('token gate', () => {
    it('asks for the token when none was passed in router state', () => {
      const { fn } = mockFetch();
      renderPage();
      expect(screen.getByLabelText('Management token')).toBeInTheDocument();
      expect(fn).not.toHaveBeenCalled();
    });

    it('uses a password input for the token', () => {
      mockFetch();
      renderPage();
      expect(screen.getByLabelText('Management token')).toHaveAttribute('type', 'password');
    });

    it('skips the gate when the token arrives in router state', async () => {
      const { calls } = mockFetch({ status: 200, body: DATA });
      renderPage({ managementToken: TOKEN });
      expect(await screen.findByText('Total clicks')).toBeInTheDocument();
      expect(calls[0]?.headers['x-management-token']).toBe(TOKEN);
    });

    it('loads analytics after the token is typed in', async () => {
      const { calls } = mockFetch({ status: 200, body: DATA });
      const user = userEvent.setup();
      renderPage();
      await user.type(screen.getByLabelText('Management token'), TOKEN);
      await user.click(screen.getByRole('button', { name: /view analytics/i }));
      expect(await screen.findByText('Total clicks')).toBeInTheDocument();
      expect(calls[0]?.headers['x-management-token']).toBe(TOKEN);
    });

    it('removes the token from the history entry once it has been read', async () => {
      mockFetch({ status: 200, body: DATA });
      renderPage({ managementToken: TOKEN });
      await screen.findByText('Total clicks');
      await waitFor(() =>
        expect(screen.getByTestId('location').getAttribute('data-state')).toBe('null'),
      );
    });

    it('never puts the token in the page URL', async () => {
      mockFetch({ status: 200, body: DATA });
      renderPage({ managementToken: TOKEN });
      await screen.findByText('Total clicks');
      expect(screen.getByTestId('location').textContent).not.toContain(TOKEN);
      expect(window.location.href).not.toContain(TOKEN);
    });
  });

  describe('loading and errors', () => {
    it('shows a spinner while loading', async () => {
      vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => undefined)));
      renderPage({ managementToken: TOKEN });
      expect(await screen.findByText(/loading analytics/i)).toBeInTheDocument();
    });

    it('shows "Invalid token" and the gate again on 401', async () => {
      mockFetch({ status: 401, body: { error: 'UNAUTHORIZED', message: 'Invalid or missing token.' } });
      renderPage({ managementToken: 'wrong' });
      expect(await screen.findByText(/invalid token/i)).toBeInTheDocument();
      expect(screen.getByLabelText('Management token')).toBeInTheDocument();
    });

    it('can retry with a corrected token after a 401', async () => {
      mockFetch(
        { status: 401, body: { error: 'UNAUTHORIZED', message: 'x' } },
        { status: 200, body: DATA },
      );
      const user = userEvent.setup();
      renderPage({ managementToken: 'wrong' });
      await screen.findByText(/invalid token/i);
      await user.type(screen.getByLabelText('Management token'), TOKEN);
      await user.click(screen.getByRole('button', { name: /view analytics/i }));
      expect(await screen.findByText('Total clicks')).toBeInTheDocument();
    });

    it('shows "Link not found" on 404', async () => {
      mockFetch({ status: 404, body: { error: 'NOT_FOUND', message: 'Short code does not exist.' } });
      renderPage({ managementToken: TOKEN });
      expect(await screen.findByRole('alert')).toHaveTextContent(/link not found/i);
    });

    it('shows a generic error with the request ID on 500', async () => {
      mockFetch({ status: 500, body: { error: 'INTERNAL_ERROR', message: 'x', requestId: 'req-9' } });
      renderPage({ managementToken: TOKEN });
      expect(await screen.findByRole('alert')).toHaveTextContent('req-9');
    });
  });

  describe('dashboard', () => {
    beforeEach(async () => {
      mockFetch({ status: 200, body: DATA });
      renderPage({ managementToken: TOKEN });
      await screen.findByText('Total clicks');
    });

    it('shows total clicks and unique visitors', () => {
      expect(screen.getByText('42')).toBeInTheDocument();
      expect(screen.getByText('17')).toBeInTheDocument();
    });

    it('shows the destination', () => {
      expect(screen.getByText('https://example.com/target')).toBeInTheDocument();
    });

    it('renders the clicks-by-day chart', () => {
      expect(screen.getByRole('region', { name: /clicks by day/i })).toBeInTheDocument();
    });

    it('renders the referrers chart', () => {
      expect(screen.getByRole('region', { name: /top referrers/i })).toBeInTheDocument();
    });

    it('renders the device chart', () => {
      expect(screen.getByRole('region', { name: /devices/i })).toBeInTheDocument();
    });

    it('lists countries sorted by clicks, descending, with names and shares', () => {
      const table = within(screen.getByRole('region', { name: /top countries/i })).getByRole('table');
      const rows = within(table).getAllByRole('row').slice(1);
      expect(rows.map((r) => within(r).getAllByRole('cell')[1]?.textContent)).toEqual(['30', '10', '2']);
      expect(rows[0]).toHaveTextContent('US');
      expect(rows[0]).toHaveTextContent('71%');
      expect(rows[2]).toHaveTextContent('Unknown');
    });
  });

  describe('empty analytics', () => {
    it('shows "No clicks yet" instead of empty charts', async () => {
      mockFetch({
        status: 200,
        body: {
          ...DATA,
          totalClicks: 0,
          uniqueVisitors: 0,
          clicksByDay: [],
          topReferrers: [],
          deviceBreakdown: { mobile: 0, desktop: 0, tablet: 0, bot: 0 },
          topCountries: [],
        },
      });
      renderPage({ managementToken: TOKEN });
      expect(await screen.findAllByText(/no clicks yet/i)).toHaveLength(4);
    });
  });

  describe('delete', () => {
    it('asks for confirmation before deleting', async () => {
      const { calls } = mockFetch({ status: 200, body: DATA });
      const user = userEvent.setup();
      renderPage({ managementToken: TOKEN });
      await user.click(await screen.findByRole('button', { name: /delete link/i }));
      expect(screen.getByRole('alertdialog')).toHaveTextContent(/delete abc123 permanently/i);
      expect(calls).toHaveLength(1); // only the analytics GET so far
    });

    it('can be cancelled', async () => {
      mockFetch({ status: 200, body: DATA });
      const user = userEvent.setup();
      renderPage({ managementToken: TOKEN });
      await user.click(await screen.findByRole('button', { name: /delete link/i }));
      await user.click(screen.getByRole('button', { name: /cancel/i }));
      expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    });

    it('deletes with the token and shows a confirmation', async () => {
      const { calls } = mockFetch({ status: 200, body: DATA }, { status: 204 });
      const user = userEvent.setup();
      renderPage({ managementToken: TOKEN });
      await user.click(await screen.findByRole('button', { name: /delete link/i }));
      await user.click(screen.getByRole('button', { name: /yes, delete/i }));
      expect(await screen.findByText(/link deleted/i)).toBeInTheDocument();
      expect(calls[1]).toMatchObject({ url: '/api/links/abc123', method: 'DELETE' });
      expect(calls[1]?.headers['x-management-token']).toBe(TOKEN);
      expect(screen.queryByText('Total clicks')).not.toBeInTheDocument();
    });

    it('shows an error if the delete fails', async () => {
      mockFetch(
        { status: 200, body: DATA },
        { status: 500, body: { error: 'INTERNAL_ERROR', message: 'x', requestId: 'req-1' } },
      );
      const user = userEvent.setup();
      renderPage({ managementToken: TOKEN });
      await user.click(await screen.findByRole('button', { name: /delete link/i }));
      await user.click(screen.getByRole('button', { name: /yes, delete/i }));
      expect(await screen.findByText(/could not delete the link/i)).toBeInTheDocument();
    });
  });
});
