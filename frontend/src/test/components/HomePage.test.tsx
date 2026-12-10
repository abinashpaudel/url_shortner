import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { HomePage } from '../../pages/HomePage';
import type { CreateLinkResponse } from '../../types/link';
import { mockFetch } from '../fetchMock';
import { renderWithProviders } from '../renderWithProviders';

const CREATED: CreateLinkResponse = {
  code: 'abc123',
  shortUrl: 'https://d1.cloudfront.net/abc123',
  originalUrl: 'https://example.com/a/long/path',
  managementToken: '550e8400-e29b-41d4-a716-446655440000',
  createdAt: '2026-12-10T10:00:00.000Z',
};

afterEach(() => {
  vi.unstubAllGlobals();
});

function setup() {
  const user = userEvent.setup();
  renderWithProviders(<HomePage />);
  return {
    user,
    url: screen.getByLabelText(/long url/i),
    alias: screen.getByLabelText(/custom alias/i),
    expiry: screen.getByLabelText(/expires/i),
    submit: screen.getByRole('button', { name: /^shorten$/i }),
  };
}

describe('ShortenForm', () => {
  describe('rendering', () => {
    it('renders the URL, alias and expiry fields and the submit button', () => {
      const { url, alias, expiry, submit } = setup();
      expect(url).toBeInTheDocument();
      expect(alias).toBeInTheDocument();
      expect(expiry).toHaveAttribute('type', 'datetime-local');
      expect(submit).toBeInTheDocument();
    });

    it('sets the expiry minimum to now, so past dates cannot be picked', () => {
      const { expiry } = setup();
      expect(expiry.getAttribute('min')).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
    });

    it('shows an alias character count', async () => {
      const { user, alias } = setup();
      await user.type(alias, 'abcd');
      expect(screen.getByText('4/50')).toBeInTheDocument();
    });
  });

  describe('validation', () => {
    it('disables submit while the URL is empty', () => {
      expect(setup().submit).toBeDisabled();
    });

    it('shows an error and does not call the API for a URL without http(s)', async () => {
      const { fn } = mockFetch();
      const { user, url, submit } = setup();
      await user.type(url, 'example.com/page');
      await user.click(submit);
      expect(screen.getByText(/starts with http:\/\/ or https:\/\//i)).toBeInTheDocument();
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe('submission', () => {
    it('sends only the URL when the optional fields are empty', async () => {
      const { calls } = mockFetch({ status: 201, body: CREATED });
      const { user, url, submit } = setup();
      await user.type(url, 'https://example.com/a/long/path');
      await user.click(submit);
      await screen.findByText(CREATED.shortUrl);
      expect(calls[0]?.body).toEqual({ url: 'https://example.com/a/long/path' });
    });

    it('includes customAlias when filled in', async () => {
      const { calls } = mockFetch({ status: 201, body: CREATED });
      const { user, url, alias, submit } = setup();
      await user.type(url, 'https://example.com');
      await user.type(alias, 'my-link');
      await user.click(submit);
      await screen.findByText(CREATED.shortUrl);
      expect(calls[0]?.body).toMatchObject({ customAlias: 'my-link' });
    });

    it('sends expiresAt as ISO 8601 UTC converted from local time', async () => {
      const { calls } = mockFetch({ status: 201, body: CREATED });
      const { user, url, expiry, submit } = setup();
      await user.type(url, 'https://example.com');
      fireEvent.change(expiry, { target: { value: '2030-06-15T09:30' } });
      await user.click(submit);
      await screen.findByText(CREATED.shortUrl);
      expect(calls[0]?.body).toMatchObject({
        expiresAt: new Date('2030-06-15T09:30').toISOString(),
      });
    });

    it('disables the button and shows progress while the request is in flight', async () => {
      let release: () => void = () => undefined;
      vi.stubGlobal(
        'fetch',
        vi.fn(
          () =>
            new Promise<Response>((resolve) => {
              release = () => resolve(new Response(JSON.stringify(CREATED), { status: 201 }));
            }),
        ),
      );
      const { user, url, submit } = setup();
      await user.type(url, 'https://example.com');
      await user.click(submit);
      expect(await screen.findByRole('button', { name: /shortening/i })).toBeDisabled();
      release();
      await screen.findByText(CREATED.shortUrl);
    });

    it('shows the API error message when creation fails', async () => {
      mockFetch({ status: 409, body: { error: 'ALIAS_TAKEN', message: 'This alias is already in use.' } });
      const { user, url, alias, submit } = setup();
      await user.type(url, 'https://example.com');
      await user.type(alias, 'taken');
      await user.click(submit);
      expect(await screen.findByRole('alert')).toHaveTextContent(/already taken/i);
    });

    it('shows server validation messages as written', async () => {
      mockFetch({
        status: 400,
        body: { error: 'INVALID_URL', message: 'URL must not contain a username or password.' },
      });
      const { user, url, submit } = setup();
      await user.type(url, 'https://google.com@evil.com');
      await user.click(submit);
      expect(await screen.findByRole('alert')).toHaveTextContent(
        'URL must not contain a username or password.',
      );
    });
  });
});

describe('ResultCard', () => {
  async function created() {
    mockFetch({ status: 201, body: CREATED });
    const s = setup();
    await s.user.type(s.url, 'https://example.com/a/long/path');
    await s.user.click(s.submit);
    await screen.findByText(CREATED.shortUrl);
    return s;
  }

  it('displays the short URL as a link that opens in a new tab safely', async () => {
    await created();
    const link = screen.getByRole('link', { name: CREATED.shortUrl });
    expect(link).toHaveAttribute('href', CREATED.shortUrl);
    expect(link).toHaveAttribute('rel', expect.stringContaining('noopener'));
  });

  it('displays the management token in a read-only input', async () => {
    await created();
    const token = screen.getByLabelText(/management token/i);
    expect(token).toHaveValue(CREATED.managementToken);
    expect(token).toHaveAttribute('readonly');
  });

  it('warns that the token will not be shown again', async () => {
    await created();
    expect(screen.getByText(/will not be shown again/i)).toBeInTheDocument();
  });

  it('copies the short URL to the clipboard and shows confirmation', async () => {
    const { user } = await created();
    await user.click(screen.getByRole('button', { name: /copy link/i }));
    expect(await navigator.clipboard.readText()).toBe(CREATED.shortUrl);
    expect(screen.getByRole('button', { name: /copied/i })).toBeInTheDocument();
  });

  it('copies the management token', async () => {
    const { user } = await created();
    await user.click(screen.getByRole('button', { name: /copy token/i }));
    expect(await navigator.clipboard.readText()).toBe(CREATED.managementToken);
  });

  it('"View analytics" goes to /analytics/{code} with the token in router state, not the URL', async () => {
    const { user } = await created();
    await user.click(screen.getByRole('button', { name: /view analytics/i }));
    const location = screen.getByTestId('location');
    expect(location).toHaveTextContent('/analytics/abc123');
    expect(location.textContent).not.toContain(CREATED.managementToken);
    expect(JSON.parse(location.getAttribute('data-state') ?? 'null')).toEqual({
      managementToken: CREATED.managementToken,
    });
  });

  it('never puts the token in any href', async () => {
    await created();
    for (const a of screen.getAllByRole('link')) {
      expect(a.getAttribute('href') ?? '').not.toContain(CREATED.managementToken);
    }
  });

  it('never stores the token in localStorage or sessionStorage', async () => {
    await created();
    expect(JSON.stringify({ ...localStorage })).not.toContain(CREATED.managementToken);
    expect(JSON.stringify({ ...sessionStorage })).not.toContain(CREATED.managementToken);
  });

  it('"Shorten another link" returns to an empty form', async () => {
    const { user } = await created();
    await user.click(screen.getByRole('button', { name: /shorten another/i }));
    await waitFor(() => expect(screen.getByLabelText(/long url/i)).toHaveValue(''));
  });
});

describe('ExistingLinkForm', () => {
  it.each([
    ['a bare code', 'abc123'],
    ['a full short URL', 'https://d1.cloudfront.net/abc123'],
  ])('opens the analytics page from %s', async (_label, input) => {
    const user = userEvent.setup();
    renderWithProviders(<HomePage />);
    await user.type(screen.getByLabelText(/already have a short link/i), input);
    await user.click(screen.getByRole('button', { name: /^open$/i }));
    expect(screen.getByTestId('location')).toHaveTextContent('/analytics/abc123');
  });

  it('rejects input that is not a code', async () => {
    const user = userEvent.setup();
    renderWithProviders(<HomePage />);
    await user.type(screen.getByLabelText(/already have a short link/i), 'not valid!');
    await user.click(screen.getByRole('button', { name: /^open$/i }));
    expect(screen.getByText(/enter a short link or its code/i)).toBeInTheDocument();
  });
});
