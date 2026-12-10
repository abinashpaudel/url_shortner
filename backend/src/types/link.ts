/** A record in the `url-links` DynamoDB table. */
export interface LinkItem {
  /** Partition key: the short code or custom alias. */
  code: string;
  originalUrl: string;
  /** ISO 8601 creation timestamp. */
  createdAt: string;
  /** Unix epoch seconds. Doubles as the DynamoDB TTL attribute. Absent means no expiry. */
  expiresAt?: number;
  /** SHA-256 hex digest of the management token. The raw token is never stored. */
  managementTokenHash: string;
  clickCount: number;
  /** SHA-256 hex digest of the creator's IP. Used for abuse tracking only. */
  creatorIpHash: string;
  isCustomAlias: boolean;
}
