/** Machine-readable error codes returned in API error responses. */
export type AppErrorCode =
  | 'INVALID_REQUEST'
  | 'PAYLOAD_TOO_LARGE'
  | 'INVALID_URL'
  | 'INVALID_ALIAS'
  | 'ALIAS_RESERVED'
  | 'INVALID_EXPIRY'
  | 'EXPIRY_IN_PAST'
  | 'ALIAS_TAKEN'
  | 'CODE_COLLISION'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'EXPIRED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR';

/** An expected, client-facing error. Anything else is treated as an unexpected 500. */
export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    public readonly message: string,
    public readonly httpStatus: number,
  ) {
    super(message);
    this.name = 'AppError';
  }
}
