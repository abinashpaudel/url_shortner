import { createHash } from 'crypto';

/**
 * Returns the SHA-256 hex digest of an IP address.
 * Raw IPs are never persisted; the hash still lets us count distinct visitors.
 */
export function hashIp(ip: string): string {
  return createHash('sha256').update(ip).digest('hex');
}
