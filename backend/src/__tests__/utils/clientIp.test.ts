import { getClientIp } from '../../utils/clientIp';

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
