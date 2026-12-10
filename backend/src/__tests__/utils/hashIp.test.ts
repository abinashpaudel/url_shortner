import { hashIp } from '../../utils/hashIp';

describe('hashIp', () => {
  it('returns a 64-character lowercase hex string', () => {
    expect(hashIp('1.2.3.4')).toMatch(/^[0-9a-f]{64}$/);
  });

  it('matches the known SHA-256 of "1.2.3.4" (computed with shasum)', () => {
    expect(hashIp('1.2.3.4')).toBe(
      '6694f83c9f476da31f5df6bcc520034e7e57d421d247b9d34f49edbfc84a764c',
    );
  });

  it('is deterministic', () => {
    expect(hashIp('203.0.113.9')).toBe(hashIp('203.0.113.9'));
  });

  it('differs for different IPs', () => {
    expect(hashIp('1.2.3.4')).not.toBe(hashIp('1.2.3.5'));
  });

  it('does not return or contain the raw IP', () => {
    const hash = hashIp('1.2.3.4');
    expect(hash).not.toBe('1.2.3.4');
    expect(hash).not.toContain('1.2.3.4');
  });
});
