import { Hono } from 'hono';
import { clientIpFromRequest, getClientIp, parseViewerAddress } from '../../utils/clientIp';

describe('getClientIp', () => {
  it('returns the first address of a list', () => {
    expect(getClientIp('203.0.113.7, 10.0.0.1, 10.0.0.2')).toBe('203.0.113.7');
  });

  it('returns a single address as-is', () => {
    expect(getClientIp('203.0.113.7')).toBe('203.0.113.7');
  });

  it('trims whitespace', () => {
    expect(getClientIp('  203.0.113.7  , 10.0.0.1')).toBe('203.0.113.7');
  });

  it.each([undefined, '', '   ', ','])('returns "unknown" for %p', (value) => {
    expect(getClientIp(value)).toBe('unknown');
  });
});

describe('parseViewerAddress', () => {
  it.each([
    ['198.51.100.10:46532', '198.51.100.10'],
    ['2001:db8::1:46532', '2001:db8::1'],
    ['2001:0db8:85a3:0000:0000:8a2e:0370:7334:443', '2001:0db8:85a3:0000:0000:8a2e:0370:7334'],
  ])('extracts the IP from %s', (value, ip) => {
    expect(parseViewerAddress(value)).toBe(ip);
  });

  it.each([undefined, '', '   ', '198.51.100.10', ':443', 'evil<script>:1', 'host.example:443'])(
    'returns undefined for %p',
    (value) => {
      expect(parseViewerAddress(value)).toBeUndefined();
    },
  );
});

describe('clientIpFromRequest', () => {
  async function ipFor(headers: Record<string, string>): Promise<string> {
    const app = new Hono();
    app.get('/', (c) => c.text(clientIpFromRequest(c)));
    return (await app.request('/', { headers })).text();
  }

  it('prefers CloudFront-Viewer-Address over a forgeable X-Forwarded-For', async () => {
    expect(
      await ipFor({
        'CloudFront-Viewer-Address': '198.51.100.10:46532',
        'X-Forwarded-For': '1.2.3.4, 198.51.100.10',
      }),
    ).toBe('198.51.100.10');
  });

  it('falls back to the first X-Forwarded-For entry without CloudFront', async () => {
    expect(await ipFor({ 'X-Forwarded-For': '203.0.113.7, 10.0.0.1' })).toBe('203.0.113.7');
  });

  it('falls back when CloudFront-Viewer-Address is malformed', async () => {
    expect(
      await ipFor({ 'CloudFront-Viewer-Address': 'garbage', 'X-Forwarded-For': '203.0.113.7' }),
    ).toBe('203.0.113.7');
  });

  it('returns "unknown" with neither header', async () => {
    expect(await ipFor({})).toBe('unknown');
  });
});
