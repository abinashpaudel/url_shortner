import { normalizeUrl, validateAlias, validateUrl } from '../../services/ValidationService';

function expectInvalidUrl(url: string): void {
  expect(validateUrl(url)).toMatchObject({ valid: false, error: 'INVALID_URL' });
}

describe('validateUrl: security hardening (TASK-016)', () => {
  describe('scheme injection', () => {
    it.each([
      'javascript:alert(document.cookie)',
      'javascript:void(0)',
      'JAVASCRIPT:alert(1)',
      'JaVaScRiPt:alert(1)',
      ' javascript:alert(1)',
      'data:text/html,<h1>XSS</h1>',
      'data:image/png;base64,iVBORw0KGgo=',
      'file:///etc/passwd',
      'file:///C:/Windows/System32',
      'vbscript:msgbox(1)',
      'ftp://files.example.com',
      'ws://example.com',
      'blob:https://example.com/uuid',
    ])('rejects %s', expectInvalidUrl);

    it.each(['HTTPS://EXAMPLE.COM', 'Http://example.com'])('accepts upper-case %s', (url) => {
      expect(validateUrl(url)).toEqual({ valid: true });
    });
  });

  describe('AWS IMDS / SSRF', () => {
    it.each([
      'http://169.254.169.254',
      'http://169.254.169.254/latest/meta-data/iam/security-credentials/',
      'http://169.254.0.1',
      'http://[fd00:ec2::254]', // IMDS over IPv6
    ])('rejects %s', expectInvalidUrl);
  });

  describe('private, reserved and special-purpose ranges', () => {
    it.each([
      'http://10.0.0.1',
      'http://10.255.255.255',
      'http://172.16.0.1',
      'http://172.31.255.255',
      'http://192.168.0.1',
      'http://192.168.255.255',
      'http://100.64.0.1', // carrier-grade NAT
      'http://100.127.255.255',
      'http://198.18.0.1', // benchmarking
      'http://198.19.255.255',
      'http://224.0.0.1', // multicast
      'http://240.0.0.1', // reserved
      'http://255.255.255.255', // broadcast
      'http://0.0.0.0',
      'http://localhost',
      'http://LOCALHOST',
      'http://[::1]',
    ])('rejects %s', expectInvalidUrl);

    it.each([
      'http://11.0.0.1',
      'http://172.15.255.255',
      'http://172.32.0.1',
      'http://192.169.0.1',
      'http://100.63.255.255',
      'http://100.128.0.1',
      'http://198.17.255.255',
      'http://198.20.0.1',
      'http://223.255.255.255',
      'http://8.8.8.8',
    ])('accepts public address %s', (url) => {
      expect(validateUrl(url)).toEqual({ valid: true });
    });
  });

  describe('alternative IP spellings (the parser normalises these first)', () => {
    it.each([
      'http://0x7f.0.0.1',
      'http://0177.0.0.1',
      'http://2130706433',
      'http://127.1',
      'http://0xa9fea9fe', // 169.254.169.254
      'http://[::ffff:169.254.169.254]',
      'http://[0:0:0:0:0:0:0:1]',
    ])('rejects %s', expectInvalidUrl);
  });

  describe('embedded credentials', () => {
    it.each([
      'https://google.com@evil.com/login',
      'https://user:pass@example.com',
      'https://user@example.com',
      'https://:pass@example.com',
      'https://paypal.com%40evil.com@evil.com',
    ])('rejects %s', expectInvalidUrl);

    it('still accepts an @ in the path or query', () => {
      expect(validateUrl('https://example.com/u/@handle?email=a@b.com')).toEqual({ valid: true });
    });
  });

  describe('length after normalisation', () => {
    it('rejects a URL that only exceeds the limit once percent-encoded', () => {
      const raw = 'https://example.com/' + 'é'.repeat(700); // ~720 chars raw, ~4220 encoded
      expect(raw.length).toBeLessThan(2048);
      expectInvalidUrl(raw);
    });
  });
});

describe('normalizeUrl', () => {
  it.each([
    ['https://例え.jp/', 'https://xn--r8jz45g.jp/'],
    ['https://example.com/日本', 'https://example.com/%E6%97%A5%E6%9C%AC'],
    ['https://example.com/a b?q=c d', 'https://example.com/a%20b?q=c%20d'],
    ['HTTPS://EXAMPLE.COM', 'https://example.com/'],
    ['https://example.com:443/x', 'https://example.com/x'],
  ])('normalises %s to %s', (input, expected) => {
    expect(normalizeUrl(input)).toBe(expected);
  });

  it('always produces printable ASCII that is safe in a Location header', () => {
    for (const url of ['https://例え.jp/パス?キー=値#フラグ', 'https://example.com/a b\u00e9']) {
      expect(normalizeUrl(url)).toMatch(/^[\x21-\x7e]+$/);
    }
  });

  it('leaves an already-normal URL unchanged', () => {
    expect(normalizeUrl('https://example.com/path?q=1#frag')).toBe(
      'https://example.com/path?q=1#frag',
    );
  });
});

describe('validateAlias: security (TASK-016)', () => {
  describe('reserved words', () => {
    it.each([
      'api',
      'health',
      'admin',
      'login',
      'logout',
      'dashboard',
      'static',
      'favicon.ico',
      'robots.txt',
    ])('rejects %s as ALIAS_RESERVED', (alias) => {
      expect(validateAlias(alias)).toMatchObject({ valid: false, error: 'ALIAS_RESERVED' });
    });
  });

  describe('injection attempts', () => {
    it.each([
      '../admin',
      '../../etc/passwd',
      '<script>alert(1)</script>',
      '<script>',
      "' OR 1=1--",
      'alias with spaces',
      '%2F%2Finjection',
      'abc/def',
      'abc\\def',
      'abc\ndef',
      'abc\u0000def',
      'ａｂｃ', // full-width letters
      'café',
    ])('rejects %p as INVALID_ALIAS', (alias) => {
      expect(validateAlias(alias)).toMatchObject({ valid: false, error: 'INVALID_ALIAS' });
    });
  });

  describe('length', () => {
    it('rejects length 2', () => {
      expect(validateAlias('ab').valid).toBe(false);
    });
    it('accepts length 3', () => {
      expect(validateAlias('abc').valid).toBe(true);
    });
    it('accepts length 50', () => {
      expect(validateAlias('a'.repeat(50)).valid).toBe(true);
    });
    it('rejects length 51', () => {
      expect(validateAlias('a'.repeat(51)).valid).toBe(false);
    });
  });

  describe('valid aliases', () => {
    it.each(['my-link', 'MyLink123', 'my_link', 'ABC', 'a-b-c-1-2-3'])('accepts %s', (alias) => {
      expect(validateAlias(alias)).toEqual({ valid: true });
    });
  });
});
