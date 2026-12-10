# TASK-016: Harden URL Validation (Private IPs, Scheme Allowlist)

**Scenario**: Ambiguous — "Make the links more secure"  
**Depends On**: TASK-002  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Extend and harden `ValidationService` with additional security rules identified during threat modelling. TASK-002 builds the basic validation structure; this task adds the security-critical rules that prevent the most dangerous attack vectors (see THREAT_MODEL.md TM-002, TM-005, TM-006).

**File modified**: `backend/src/services/ValidationService.ts`

**Additional validations to add:**

1. **Scheme allowlist (strict)**: Reject anything not exactly `http` or `https` after lowercasing. Specifically must reject:
   - `javascript:` (XSS via browser execution)
   - `data:` (XSS via data URIs)
   - `vbscript:` (IE-era XSS)
   - `file:` (local file access)
   - `ftp:` (not http/https)
   - Protocol-relative `//` (no scheme)

2. **Private/reserved IP ranges** (all RFC1918 + link-local + loopback):
   - `127.0.0.0/8` — loopback
   - `10.0.0.0/8` — RFC1918
   - `172.16.0.0/12` — RFC1918
   - `192.168.0.0/16` — RFC1918
   - `169.254.0.0/16` — link-local (AWS IMDS: `169.254.169.254`)
   - `0.0.0.0`
   - `localhost` (hostname)
   - `::1` (IPv6 loopback)

3. **URL length**: max 2048 characters (may already be in TASK-002 — confirm and retain)

4. **Hostname must not be empty**: After parsing, `new URL(input).hostname` must be a non-empty string

Also implement `ValidationService.validateAlias()` in this task (or confirm it was added in TASK-002):

```typescript
validateAlias(alias: string): ValidationResult
// Rules:
//   - regex: ^[a-zA-Z0-9_-]{3,50}$
//   - not in RESERVED_WORDS list
// Returns { valid: true } or { valid: false, error: 'INVALID_ALIAS' | 'ALIAS_RESERVED' }

const RESERVED_WORDS = [
  'api', 'health', 'static', 'dashboard', 'admin',
  'login', 'logout', 'favicon.ico', 'robots.txt', 'sitemap.xml'
]
```

---

## Acceptance Criteria

- [ ] All TASK-002 acceptance criteria remain passing (no regression)
- [ ] `javascript:alert(1)` → `INVALID_URL`
- [ ] `data:text/html,<script>` → `INVALID_URL`
- [ ] `file:///etc/passwd` → `INVALID_URL`
- [ ] `http://169.254.169.254` → `INVALID_URL`
- [ ] `http://169.254.169.254/latest/meta-data/` → `INVALID_URL`
- [ ] `http://172.16.0.1` → `INVALID_URL`
- [ ] `http://172.31.255.255` → `INVALID_URL`
- [ ] `http://172.15.0.1` → valid (outside RFC1918 range)
- [ ] `http://172.32.0.1` → valid (outside RFC1918 range)
- [ ] `validateAlias('api')` → `ALIAS_RESERVED`
- [ ] `validateAlias('admin')` → `ALIAS_RESERVED`
- [ ] `validateAlias('../etc')` → `INVALID_ALIAS`
- [ ] `validateAlias('<script>')` → `INVALID_ALIAS`
- [ ] `validateAlias('ab')` → `INVALID_ALIAS` (too short)
- [ ] `validateAlias('my-link')` → valid
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/services/ValidationService.security.test.ts`

(Separate file from TASK-002 tests to group security-specific cases)

```
Describe: validateUrl — security hardening

  Scheme injection:
    ✓ rejects javascript:alert(document.cookie)
    ✓ rejects javascript:void(0)
    ✓ rejects JAVASCRIPT:alert(1) (case-insensitive check)
    ✓ rejects data:text/html,<h1>XSS</h1>
    ✓ rejects data:image/png;base64,iVBOR...
    ✓ rejects file:///etc/passwd
    ✓ rejects file:///C:/Windows/System32
    ✓ rejects vbscript:msgbox(1)
    ✓ rejects ftp://files.example.com

  AWS IMDS / SSRF:
    ✓ rejects http://169.254.169.254
    ✓ rejects http://169.254.169.254/latest/meta-data/iam/security-credentials/
    ✓ rejects http://169.254.0.1 (any 169.254.x.x)

  RFC1918 private ranges:
    ✓ rejects http://10.0.0.1
    ✓ rejects http://10.255.255.255
    ✓ accepts http://11.0.0.1 (not RFC1918)
    ✓ rejects http://172.16.0.1
    ✓ rejects http://172.31.255.255
    ✓ accepts http://172.15.255.255 (not in range)
    ✓ accepts http://172.32.0.1 (not in range)
    ✓ rejects http://192.168.0.1
    ✓ rejects http://192.168.255.255
    ✓ accepts http://192.169.0.1 (not RFC1918)
    ✓ rejects http://0.0.0.0
    ✓ rejects http://localhost
    ✓ rejects http://LOCALHOST (case-insensitive)
    ✓ rejects http://[::1]

Describe: validateAlias — security

  Reserved words:
    ✓ rejects "api"
    ✓ rejects "health"
    ✓ rejects "admin"
    ✓ rejects "login"
    ✓ rejects "logout"
    ✓ rejects "dashboard"
    ✓ rejects "static"
    ✓ rejects "favicon.ico"
    ✓ rejects "robots.txt"

  Injection attempts:
    ✓ rejects "../admin" (path traversal)
    ✓ rejects "../../etc/passwd"
    ✓ rejects "<script>alert(1)</script>"
    ✓ rejects "' OR 1=1--"
    ✓ rejects "alias with spaces"
    ✓ rejects "%2F%2Finjection" (URL encoded)

  Length:
    ✓ rejects alias of length 2 (too short)
    ✓ accepts alias of length 3 (minimum)
    ✓ accepts alias of length 50 (maximum)
    ✓ rejects alias of length 51 (too long)

  Valid aliases:
    ✓ accepts "my-link"
    ✓ accepts "MyLink123"
    ✓ accepts "my_link"
    ✓ accepts "ABC"
    ✓ accepts "a-b-c-1-2-3"
```
