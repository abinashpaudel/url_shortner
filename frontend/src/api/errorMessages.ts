import { ApiError } from './client';

/**
 * Turns any error into text for the user. Validation messages from the API are already
 * written for people, so they are shown as-is; other codes get friendlier wording.
 */
export function describeError(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Try again.';

  switch (err.code) {
    case 'UNAUTHORIZED':
      return "That management token doesn't match this link.";
    case 'NOT_FOUND':
    case 'HTTP_404':
      return "This short link doesn't exist. It may have been deleted.";
    case 'EXPIRED':
      return 'This link has expired.';
    case 'ALIAS_TAKEN':
      return 'That alias is already taken. Try another one.';
    case 'FORBIDDEN':
      return 'This app is not allowed to call the API (missing or invalid API key).';
    case 'RATE_LIMITED':
    case 'HTTP_429':
      return 'Too many requests. Wait a moment and try again.';
    case 'INTERNAL_ERROR':
      return `Something went wrong on our side. Try again in a moment.${
        err.requestId ? ` (Reference: ${err.requestId})` : ''
      }`;
    default:
      return err.message;
  }
}
