/** Accepts a bare code ("abc123") or a full short URL and returns the code, or "" if invalid. */
export function extractCode(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) return '';
  let candidate = trimmed;
  try {
    candidate = new URL(trimmed).pathname;
  } catch {
    // Not a URL; treat the input as a code (or a path).
  }
  const last = candidate.split('/').filter(Boolean).pop() ?? '';
  return /^[A-Za-z0-9_-]{3,50}$/.test(last) ? last : '';
}
