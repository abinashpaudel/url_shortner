import { validateUrl, MAX_URL_LENGTH } from '../../services/ValidationService';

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
