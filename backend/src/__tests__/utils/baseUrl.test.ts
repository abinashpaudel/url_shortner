import { Hono } from 'hono';
import { resolveBaseUrl } from '../../utils/baseUrl';

async function resolve(
  url: string,
  headers: Record<string, string> = {},
  configured?: string,
): Promise<string> {
  const app = new Hono();
  app.get('*', (c) => c.text(resolveBaseUrl(c, configured)));
  return (await app.request(url, { headers })).text();
}

describe('resolveBaseUrl', () => {
  it('uses the configured base URL when set', async () => {
    expect(await resolve('http://localhost/x', {}, 'https://sho.rt')).toBe('https://sho.rt');
  });

  it('strips trailing slashes from the configured URL', async () => {
    expect(await resolve('http://localhost/x', {}, 'https://sho.rt//')).toBe('https://sho.rt');
  });

  it('prefers the configured URL over X-Forwarded-Host', async () => {
    expect(
      await resolve(
        'http://localhost/x',
        { 'X-Forwarded-Host': 'd1.cloudfront.net' },
        'https://sho.rt',
      ),
    ).toBe('https://sho.rt');
  });

  it('uses https with X-Forwarded-Host', async () => {
    expect(
      await resolve('http://abc.execute-api.aws/x', { 'X-Forwarded-Host': 'd1.cloudfront.net' }),
    ).toBe('https://d1.cloudfront.net');
  });

  it('keeps a port in X-Forwarded-Host and lower-cases the host', async () => {
    expect(await resolve('http://localhost/x', { 'X-Forwarded-Host': 'Example.COM:8443' })).toBe(
      'https://example.com:8443',
    );
  });

  it('falls back to the origin the request arrived on', async () => {
    expect(await resolve('https://abc123.execute-api.us-west-2.amazonaws.com/api/links')).toBe(
      'https://abc123.execute-api.us-west-2.amazonaws.com',
    );
  });

  it.each([
    'evil.com/path',
    'evil.com@good.com',
    'https://evil.com',
    'evil.com, other.com',
    'evil.com\\x',
    '',
    'a'.repeat(254),
  ])('ignores an unsafe X-Forwarded-Host %p and uses the request origin', async (value) => {
    expect(await resolve('http://localhost/x', { 'X-Forwarded-Host': value })).toBe(
      'http://localhost',
    );
  });
});
