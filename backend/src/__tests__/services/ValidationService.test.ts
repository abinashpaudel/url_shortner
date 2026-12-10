import {
  validateUrl,
  validateAlias,
  isValidCodeFormat,
  MAX_URL_LENGTH,
  RESERVED_ALIASES,
} from '../../services/ValidationService';

function urlOfLength(length: number): string {
  const prefix = 'https://example.com/';
  return prefix + 'a'.repeat(length - prefix.length);
}

describe('validateUrl', () => {
  describe('valid URLs', () => {
    it.each([
      'https://example.com',
      'http://example.com',
      'https://sub.example.com/path?q=1#anchor',
      'https://example.com:8080/path',
      'http://172.15.0.1', // just outside RFC1918 172.16/12
      'http://172.32.0.1', // just outside RFC1918 172.16/12
      'http://8.8.8.8',
    ])('accepts %s', (url) => {
      expect(validateUrl(url)).toEqual({ valid: true });
    });

    it('accepts a URL of exactly 2048 characters', () => {
      const url = urlOfLength(MAX_URL_LENGTH);
      expect(url).toHaveLength(2048);
      expect(validateUrl(url)).toEqual({ valid: true });
    });
  });

  describe('invalid scheme', () => {
    it.each([
      'javascript:alert(document.cookie)',
      'javascript:void(0)',
      'data:text/html,<h1>hi</h1>',
      'data:image/png;base64,iVBORw0KGgo=',
      'file:///etc/passwd',
      'vbscript:msgbox(1)',
      'ftp://example.com',
      '//example.com',
    ])('rejects %s', (url) => {
      const result = validateUrl(url);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toBe('INVALID_URL');
    });
  });

  describe('private and reserved hosts', () => {
    it.each([
      'http://localhost',
      'http://localhost:8080',
      'http://LOCALHOST',
      'http://localhost.',
      'http://app.localhost',
      'http://127.0.0.1',
      'http://127.0.0.1:3000/path',
      'http://0.0.0.0',
      'http://10.0.0.1',
      'http://10.255.255.255',
      'http://172.16.0.1',
      'http://172.20.0.1',
      'http://172.31.255.255',
      'http://192.168.0.1',
      'http://192.168.255.255',
      'http://169.254.169.254',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]',
      'http://[::]',
      'http://[::ffff:127.0.0.1]',
      'http://[fd00::1]',
      'http://[fe80::1]',
      'http://0x7f.0.0.1', // URL parser normalises to 127.0.0.1
      'http://2130706433', // decimal form of 127.0.0.1
    ])('rejects %s', (url) => {
      const result = validateUrl(url);
      expect(result.valid).toBe(false);
      if (!result.valid) expect(result.error).toBe('INVALID_URL');
    });
  });

  describe('control characters', () => {
    it.each([
      ['newline', 'https://example.com/a\nb'],
      ['carriage return', 'https://example.com/a\rb'],
      ['tab', 'https://exam\tple.com'],
      ['CRLF header injection attempt', 'https://example.com/\r\nSet-Cookie: x=1'],
      ['null byte', 'https://example.com/a\0b'],
      ['DEL', 'https://example.com/a\u007fb'],
    ])('rejects a URL containing %s', (_label, url) => {
      expect(validateUrl(url)).toMatchObject({ valid: false, error: 'INVALID_URL' });
    });

    it('still accepts percent-encoded control characters', () => {
      expect(validateUrl('https://example.com/a%0Ab')).toEqual({ valid: true });
    });
  });

  describe('malformed input', () => {
    it.each([
      ['empty string', ''],
      ['whitespace only', '   '],
      ['plain text', 'not a url'],
      ['no hostname', 'https://'],
      ['no scheme', 'example.com'],
    ])('rejects %s', (_label, url) => {
      expect(validateUrl(url).valid).toBe(false);
    });

    it('rejects a URL of 2049 characters', () => {
      const url = urlOfLength(MAX_URL_LENGTH + 1);
      expect(url).toHaveLength(2049);
      expect(validateUrl(url).valid).toBe(false);
    });
  });

  describe('error shape', () => {
    it('returns { valid: false, error: INVALID_URL, message } on failure', () => {
      const result = validateUrl('javascript:alert(1)');
      expect(result).toEqual({
        valid: false,
        error: 'INVALID_URL',
        message: expect.any(String),
      });
    });

    it('returns a non-empty message', () => {
      const result = validateUrl('nope');
      if (result.valid) throw new Error('expected invalid');
      expect(result.message.length).toBeGreaterThan(0);
    });
  });

  describe('never throws', () => {
    it.each([
      ['null', null],
      ['undefined', undefined],
      ['object', {}],
      ['array', []],
      ['number', 42],
      ['boolean', true],
      ['symbol', Symbol('x')],
    ])('returns invalid for %s', (_label, input) => {
      expect(() => validateUrl(input)).not.toThrow();
      expect(validateUrl(input).valid).toBe(false);
    });
  });
});

describe('isValidCodeFormat', () => {
  it.each(['abc', 'abc123', 'My_Link-1', 'a'.repeat(50)])('accepts %s', (code) => {
    expect(isValidCodeFormat(code)).toBe(true);
  });

  it.each(['', 'ab', 'a'.repeat(51), 'favicon.ico', '..', 'a b', 'a/b', '%2e%2e', 'abc\0'])(
    'rejects %p',
    (code) => {
      expect(isValidCodeFormat(code)).toBe(false);
    },
  );
});

describe('validateAlias', () => {
  it.each(['my-link', 'MyLink123', 'my_link', 'ABC', 'a-b-c-1-2-3', 'a'.repeat(50)])(
    'accepts %s',
    (alias) => {
      expect(validateAlias(alias)).toEqual({ valid: true });
    },
  );

  it.each([
    ['too short (2)', 'ab'],
    ['too long (51)', 'a'.repeat(51)],
    ['empty', ''],
    ['path traversal', '../admin'],
    ['xss', '<script>alert(1)</script>'],
    ['sql-like', "' OR 1=1--"],
    ['spaces', 'my link'],
    ['url-encoded slash', '%2F%2Finjection'],
    ['null byte', 'abc\0def'],
  ])('rejects %s as INVALID_ALIAS', (_label, alias) => {
    expect(validateAlias(alias)).toMatchObject({ valid: false, error: 'INVALID_ALIAS' });
  });

  it.each([null, undefined, 42, {}, []])('rejects non-string %p without throwing', (input) => {
    expect(validateAlias(input)).toMatchObject({ valid: false, error: 'INVALID_ALIAS' });
  });

  it('rejects every reserved alias with ALIAS_RESERVED, in any case', () => {
    for (const word of RESERVED_ALIASES) {
      expect(validateAlias(word)).toMatchObject({ valid: false, error: 'ALIAS_RESERVED' });
      expect(validateAlias(word.toUpperCase())).toMatchObject({
        valid: false,
        error: 'ALIAS_RESERVED',
      });
    }
  });

  it('allows words that merely contain a reserved word', () => {
    expect(validateAlias('myapi')).toEqual({ valid: true });
    expect(validateAlias('admin-panel')).toEqual({ valid: true });
  });

  it.each(['analytics', 'Analytics', 'assets', 'ASSETS'])(
    'reserves the frontend path %s',
    (alias) => {
      expect(validateAlias(alias)).toMatchObject({ valid: false, error: 'ALIAS_RESERVED' });
    },
  );

  it('checks reserved words before the format, so dotted names report ALIAS_RESERVED', () => {
    expect(validateAlias('favicon.ico')).toMatchObject({ error: 'ALIAS_RESERVED' });
    expect(validateAlias('ROBOTS.TXT')).toMatchObject({ error: 'ALIAS_RESERVED' });
  });

  it('exports at least 10 reserved aliases', () => {
    expect(RESERVED_ALIASES.length).toBeGreaterThanOrEqual(10);
  });
});
