import crypto from 'crypto';
import { generateCode } from '../../utils/codeGenerator';

const ALL_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';

describe('generateCode', () => {
  describe('output format', () => {
    it('returns a string', () => {
      expect(typeof generateCode()).toBe('string');
    });

    it('returns exactly 6 characters', () => {
      for (let i = 0; i < 100; i++) {
        expect(generateCode()).toHaveLength(6);
      }
    });

    it('only contains [a-zA-Z0-9]', () => {
      for (let i = 0; i < 1000; i++) {
        expect(generateCode()).toMatch(/^[a-zA-Z0-9]{6}$/);
      }
    });

    it('never returns an empty string', () => {
      expect(generateCode()).not.toBe('');
    });
  });

  describe('randomness', () => {
    it('generates 1000 codes with no duplicates', () => {
      const codes = new Set<string>();
      for (let i = 0; i < 1000; i++) codes.add(generateCode());
      expect(codes.size).toBe(1000);
    });

    it('does not return the same value on consecutive calls', () => {
      expect(generateCode()).not.toBe(generateCode());
    });
  });

  describe('character distribution', () => {
    it('uses all 62 characters across 10,000 codes', () => {
      const seen = new Set<string>();
      for (let i = 0; i < 10000; i++) {
        for (const ch of generateCode()) seen.add(ch);
      }
      expect(seen.size).toBe(62);
      for (const ch of ALL_CHARS) expect(seen.has(ch)).toBe(true);
    });
  });

  describe('safety', () => {
    it('does not throw when called with no arguments', () => {
      expect(() => generateCode()).not.toThrow();
    });

    it('uses crypto.randomBytes', () => {
      const spy = jest.spyOn(crypto, 'randomBytes');
      generateCode();
      expect(spy).toHaveBeenCalled();
    });

    it('does not use Math.random', () => {
      const spy = jest.spyOn(Math, 'random');
      generateCode();
      expect(spy).not.toHaveBeenCalled();
    });

    it('discards out-of-range bytes to avoid modulo bias', () => {
      // 255 and 248 are >= 248 and must be skipped; 0 -> "A", 1 -> "B", etc.
      const spy = jest
        .spyOn(crypto, 'randomBytes')
        .mockImplementation(() => Buffer.from([255, 248, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
      expect(generateCode()).toBe('ABCDEF');
      expect(spy).toHaveBeenCalledTimes(1);
    });

    it('requests more random bytes when too many are discarded', () => {
      const spy = jest
        .spyOn(crypto, 'randomBytes')
        .mockImplementationOnce(() => Buffer.alloc(12, 255)) // all discarded
        .mockImplementationOnce(() => Buffer.from([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]));
      expect(generateCode()).toBe('ABCDEF');
      expect(spy).toHaveBeenCalledTimes(2);
    });
  });
});
