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

export interface CreateLinkInput {
  url: string;
  customAlias?: string;
  /** ISO 8601 timestamp from the request. */
  expiresAt?: string;
  /** Raw client IP. Hashed before it is stored. */
  creatorIp: string;
}

export interface CreateLinkResult {
  code: string;
  shortUrl: string;
  originalUrl: string;
  /** ISO 8601. Present only when the link expires. */
  expiresAt?: string;
  /** Raw management token. Returned once to the caller and never stored. */
  managementToken: string;
  createdAt: string;
}

export type ResolveResult =
  { found: true; originalUrl: string } | { found: false; reason: 'NOT_FOUND' | 'EXPIRED' };
