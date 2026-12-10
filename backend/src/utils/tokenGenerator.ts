import { createHash, randomUUID } from 'crypto';

/**
 * Generates a management token (UUID v4, 122 bits of entropy).
 * The raw token is shown to the link creator once and is never stored.
 */
export function generateToken(): string {
  return randomUUID();
}

/**
 * Returns the SHA-256 hex digest (64 chars) of a token.
 * Only this hash is persisted; see THREAT_MODEL.md TM-008.
 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
