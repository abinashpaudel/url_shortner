/**
 * Input validation for user-supplied data.
 * Pure functions: no I/O, never throw.
 */

export type ValidationResult<E extends string = 'INVALID_URL'> =
  { valid: true } | { valid: false; error: E; message: string };

export type AliasValidationResult = ValidationResult<'INVALID_ALIAS' | 'ALIAS_RESERVED'>;

export const MAX_URL_LENGTH = 2048;

const ALLOWED_PROTOCOLS = new Set(['http:', 'https:']);

// ASCII control characters (includes tab, CR and LF). The URL parser silently strips some of
// these, so a URL containing them would pass parsing but be stored, and later sent in a
// Location header, with the raw characters still in it.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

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
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 (carrier-grade NAT, often internal)
    a === 127 || // 127.0.0.0/8 (loopback)
    (a === 169 && b === 254) || // 169.254.0.0/16 (link-local, AWS IMDS)
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 (RFC1918)
    (a === 192 && b === 168) || // 192.168.0.0/16 (RFC1918)
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 (benchmarking)
    a >= 224 // 224.0.0.0/4 multicast, 240.0.0.0/4 reserved, broadcast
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
    if (CONTROL_CHARACTERS.test(input)) {
      return invalid('URL must not contain control characters.');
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
    // "https://google.com@evil.com" goes to evil.com; the part before "@" is a username.
    // Rejecting all credentials also stops passwords from being stored in links.
    if (parsed.username !== '' || parsed.password !== '') {
      return invalid('URL must not contain a username or password.');
    }
    // Normalisation can lengthen a URL (percent-encoding, punycode), so check the stored form too.
    if (parsed.href.length > MAX_URL_LENGTH) {
      return invalid(`URL must not exceed ${MAX_URL_LENGTH} characters.`);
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

/**
 * Returns the URL in the form that is stored and sent in the Location header: the WHATWG
 * serialisation, which is plain ASCII (punycode hosts, percent-encoded path and query).
 * Call only after validateUrl has accepted the input.
 */
export function normalizeUrl(input: string): string {
  return new URL(input).href;
}

/** Aliases that would collide with system routes or common conventions. Compared case-insensitively. */
export const RESERVED_ALIASES: readonly string[] = [
  'api', // system route prefix
  'health', // health check endpoint
  'static', // static asset path
  'dashboard', // frontend route
  'analytics', // frontend route (/analytics/:code)
  'assets', // Vite build output folder served by the frontend
  'admin', // administrative connotation
  'login', // future auth route
  'logout', // future auth route
  'favicon.ico', // browsers request this automatically
  'robots.txt', // crawler standard
  'sitemap.xml', // SEO standard
  'www', // subdomain confusion
  'mail', // common subdomain
  'ftp', // common subdomain
];

const ALIAS_PATTERN = /^[a-zA-Z0-9_-]{3,50}$/;

/** True if the string could be a stored code (random code or alias). Anything else cannot exist. */
export function isValidCodeFormat(code: string): boolean {
  return ALIAS_PATTERN.test(code);
}

export function isReservedAlias(alias: string): boolean {
  return RESERVED_ALIASES.includes(alias.toLowerCase());
}

/**
 * Validates a custom alias: 3-50 characters from [a-zA-Z0-9_-] and not reserved.
 * Reserved words are checked first so "favicon.ico" reports ALIAS_RESERVED, not INVALID_ALIAS.
 */
export function validateAlias(input: unknown): AliasValidationResult {
  if (typeof input !== 'string') {
    return { valid: false, error: 'INVALID_ALIAS', message: 'Alias must be a string.' };
  }
  if (isReservedAlias(input)) {
    return { valid: false, error: 'ALIAS_RESERVED', message: 'This alias is reserved.' };
  }
  if (!ALIAS_PATTERN.test(input)) {
    return {
      valid: false,
      error: 'INVALID_ALIAS',
      message: 'Alias must be 3-50 characters: letters, numbers, hyphen or underscore.',
    };
  }
  return { valid: true };
}
