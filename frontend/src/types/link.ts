/** Request body for POST /api/links (SPECIFICATION.md 4.1). */
export interface CreateLinkRequest {
  url: string;
  customAlias?: string;
  /** ISO 8601 with timezone. */
  expiresAt?: string;
}

/** Response from POST /api/links. */
export interface CreateLinkResponse {
  code: string;
  shortUrl: string;
  originalUrl: string;
  expiresAt?: string;
  /** Shown once. Needed to view analytics or delete the link. */
  managementToken: string;
  createdAt: string;
}

/** Error envelope returned by every failing API call. */
export interface ApiErrorBody {
  error: string;
  message: string;
  requestId?: string;
}
