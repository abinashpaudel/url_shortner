/**
 * Input validation for user-supplied data.
 * Pure functions: no I/O, never throw.
 */

export type ValidationResult =
  | { valid: true }
  | { valid: false; error: 'INVALID_URL'; message: string };

export const MAX_URL_LENGTH = 2048;

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

function invalid(message: string): ValidationResult {
  return { valid: false, error: 'INVALID_URL', message };
}

/** Returns true if the dotted-quad IPv4 string is loopback, private, link-local or unspecified. */
function isPrivateIPv4(host: string): boolean {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!match) return false;
  const a = Number(match[1]);
  const b = Number(match[2]);

  return (
    a === 0 || // 0.0.0.0/8 (unspecified)
    a === 10 || // 10.0.0.0/8 (RFC1918)
    a === 127 || // 127.0.0.0/8 (loopback)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link-local, AWS IMDS)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC1918)
    (a === 192 && b === 168) // 192.168.0.0/16 (RFC1918)
  );
}

/** Returns true for bracketed IPv6 literals that are loopback, unspecified, mapped, ULA or link-local. */
function isPrivateIPv6(host: string): boolean {
  if (!host.startsWith('[') || !host.endsWith(']')) return false;
  const addr = host.slice(1, -1).toLowerCase();

  return (
    addr === '::1' || // loopback
    addr === '::' || // unspecified
    addr.startsWith('::ffff:') || // IPv4-mapped (could wrap a private IPv4)
    addr.startsWith('fc') || // fc00::/7 unique local
    addr.startsWith('fd') ||
    /^fe[89ab]/.test(addr) // fe80::/10 link-local
  );
}

function isBlockedHostname(hostname: string): boolean {
  // Strip a single trailing dot ("localhost.") before comparing.
  const host = hostname.toLowerCase().replace(/\.$/, '');
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    isPrivateIPv4(host) ||
    isPrivateIPv6(host)
  );
}

/**
 * Validates a URL submitted for shortening.
 * Rules, in order: non-empty string, length, parseable, http(s) only,
 * non-empty hostname, not a private/reserved host.
 */
export function validateUrl(input: unknown): ValidationResult {
  try {
    if (typeof input !== 'string' || input.trim().length === 0) {
      return invalid('URL must be a non-empty string.');
    }
    if (input.length > MAX_URL_LENGTH) {
      return invalid(`URL must not exceed ${MAX_URL_LENGTH} characters.`);
    }

    let parsed: URL;
    try {
      parsed = new URL(input);
    } catch {
      return invalid('URL is not well formed.');
    }

    if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
      return invalid('URL scheme must be http or https.');
    }
    if (parsed.hostname.length === 0) {
      return invalid('URL must include a hostname.');
    }
    if (isBlockedHostname(parsed.hostname)) {
      return invalid('URL host is not allowed.');
    }

    return { valid: true };
  } catch {
    // Defensive: this function must never throw.
    return invalid('URL could not be validated.');
  }
}
