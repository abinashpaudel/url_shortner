import { randomBytes } from 'crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
export const CODE_LENGTH = 6;

// Largest multiple of the alphabet size that fits in a byte (62 * 4 = 248).
// Bytes at or above this value are discarded so every character is equally likely
// (a plain `byte % 62` would favour the first 8 characters).
const MAX_UNBIASED_BYTE = 256 - (256 % ALPHABET.length);

/**
 * Generates a random 6-character code from [a-zA-Z0-9] (62^6 ≈ 56.8 billion values).
 * Uses crypto.randomBytes, so codes are not predictable.
 * Collision handling is the caller's responsibility (see LinkService).
 */
export function generateCode(): string {
  let code = '';
  while (code.length < CODE_LENGTH) {
    const bytes = randomBytes(CODE_LENGTH * 2);
    for (const byte of bytes) {
      if (byte >= MAX_UNBIASED_BYTE) continue;
      code += ALPHABET[byte % ALPHABET.length];
      if (code.length === CODE_LENGTH) break;
    }
  }
  return code;
}
