import crypto from 'crypto';
import { generateToken, hashToken, verifyToken } from '../../utils/tokenGenerator';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

describe('generateToken', () => {
  it('returns a string', () => {
    expect(typeof generateToken()).toBe('string');
  });

  it('matches the UUID v4 format', () => {
    for (let i = 0; i < 100; i++) {
      expect(generateToken()).toMatch(UUID_V4);
    }
  });

  it('returns different values on consecutive calls', () => {
    expect(generateToken()).not.toBe(generateToken());
  });

  it('produces no duplicates across 1000 calls', () => {
    const tokens = new Set<string>();
    for (let i = 0; i < 1000; i++) tokens.add(generateToken());
    expect(tokens.size).toBe(1000);
  });
});

describe('hashToken', () => {
  // Reference values computed independently with `shasum -a 256`.
  it('produces the known SHA-256 for "hello"', () => {
    expect(hashToken('hello')).toBe(
      '2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824',
    );
  });

  it('produces the known SHA-256 for a UUID', () => {
    expect(hashToken('550e8400-e29b-41d4-a716-446655440000')).toBe(
      'a3a9e1ed9732cab28868127be00f1ce921acaefdd5c3b23a6e9e0072bd9c1a34',
    );
  });

  it('does not throw for an empty string and returns the known empty-input hash', () => {
    expect(() => hashToken('')).not.toThrow();
    expect(hashToken('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
  });

  it('is deterministic', () => {
    const token = generateToken();
    expect(hashToken(token)).toBe(hashToken(token));
  });

  it('returns different hashes for different inputs', () => {
    expect(hashToken('a')).not.toBe(hashToken('b'));
  });

  it('always returns 64 lowercase hex characters', () => {
    for (const input of ['', 'x', generateToken(), 'a'.repeat(10000)]) {
      expect(hashToken(input)).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('never returns the raw token', () => {
    const token = generateToken();
    expect(hashToken(token)).not.toBe(token);
    expect(hashToken(token)).not.toContain(token);
  });
});

describe('verifyToken', () => {
  it('returns true when the presented token hashes to the stored hash', () => {
    const token = generateToken();
    expect(verifyToken(token, hashToken(token))).toBe(true);
  });

  it('returns false for a wrong token', () => {
    expect(verifyToken(generateToken(), hashToken(generateToken()))).toBe(false);
  });

  it('returns false for an empty token', () => {
    expect(verifyToken('', hashToken(generateToken()))).toBe(false);
  });

  it('returns false when one character of the stored hash is changed', () => {
    const token = generateToken();
    const hash = hashToken(token);
    const tampered = (hash[0] === 'a' ? 'b' : 'a') + hash.slice(1);
    expect(verifyToken(token, tampered)).toBe(false);
  });

  it('returns false for a malformed or wrong-length stored hash', () => {
    const token = generateToken();
    expect(verifyToken(token, '')).toBe(false);
    expect(verifyToken(token, 'zz')).toBe(false);
    expect(verifyToken(token, hashToken(token).slice(0, 62))).toBe(false);
  });

  it('does not accept the raw token in place of its hash', () => {
    const token = generateToken();
    expect(verifyToken(token, token)).toBe(false);
  });

  it('compares with crypto.timingSafeEqual', () => {
    const spy = jest.spyOn(crypto, 'timingSafeEqual');
    const token = generateToken();
    verifyToken(token, hashToken(token));
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
