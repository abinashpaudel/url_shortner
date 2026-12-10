# TASK-002: Implement URL Validation Service

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Implement `ValidationService.validateUrl()` — the core function that accepts or rejects a URL submitted by a user before it is stored or shortened. This is a pure business logic module with no external dependencies (no DynamoDB, no HTTP). It must be fully unit-testable in isolation.

**File**: `backend/src/services/ValidationService.ts`

**Validation rules (applied in order, fail fast):**

1. Input must be a non-empty string
2. Input must parse successfully with the `URL` constructor
3. Scheme must be exactly `http` or `https` (case-insensitive)
4. URL length must not exceed 2048 characters
5. Hostname must not resolve to a private or reserved IP range:
   - `localhost`
   - `127.x.x.x` (loopback)
   - `10.x.x.x` (RFC1918 private)
   - `172.16.x.x – 172.31.x.x` (RFC1918 private)
   - `192.168.x.x` (RFC1918 private)
   - `169.254.x.x` (link-local / AWS IMDS)
   - `0.0.0.0`
   - `::1` (IPv6 loopback)
6. Hostname must not be an empty string

**Return type:**
```typescript
type ValidationResult =
  | { valid: true }
  | { valid: false; error: 'INVALID_URL'; message: string }
```

The function never throws — it always returns a `ValidationResult`.

---

## Acceptance Criteria

- [ ] `validateUrl` is exported from `ValidationService.ts`
- [ ] Returns `{ valid: true }` for a well-formed `https://example.com` URL
- [ ] Returns `{ valid: true }` for URLs with paths, query strings, and fragments
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `javascript:alert(1)`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `data:text/html,...`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `file:///etc/passwd`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `vbscript:...`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://localhost`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://127.0.0.1`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://10.0.0.1`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://172.20.0.1`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://192.168.1.1`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for `http://169.254.169.254`
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for empty string
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for a plain string with no scheme
- [ ] Returns `{ valid: false, error: 'INVALID_URL' }` for a URL > 2048 characters
- [ ] Function never throws for any input
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/services/ValidationService.test.ts`

```
Describe: validateUrl

  Valid URLs:
    ✓ accepts https://example.com
    ✓ accepts http://example.com
    ✓ accepts https://sub.example.com/path?q=1#anchor
    ✓ accepts https://example.com:8080/path
    ✓ accepts very long but valid URL (exactly 2048 chars)

  Invalid — scheme:
    ✓ rejects javascript:alert(document.cookie)
    ✓ rejects javascript:void(0)
    ✓ rejects data:text/html,<h1>hi</h1>
    ✓ rejects data:image/png;base64,...
    ✓ rejects file:///etc/passwd
    ✓ rejects vbscript:msgbox(1)
    ✓ rejects ftp://example.com
    ✓ rejects //example.com (protocol-relative)

  Invalid — private/reserved hosts:
    ✓ rejects http://localhost
    ✓ rejects http://localhost:8080
    ✓ rejects http://127.0.0.1
    ✓ rejects http://127.0.0.1:3000/path
    ✓ rejects http://0.0.0.0
    ✓ rejects http://10.0.0.1
    ✓ rejects http://10.255.255.255
    ✓ rejects http://172.16.0.1
    ✓ rejects http://172.31.255.255
    ✓ rejects http://172.15.0.1 (should PASS — not in range)
    ✓ rejects http://192.168.0.1
    ✓ rejects http://192.168.255.255
    ✓ rejects http://169.254.169.254
    ✓ rejects http://[::1]

  Invalid — format:
    ✓ rejects empty string
    ✓ rejects whitespace-only string "   "
    ✓ rejects plain text "not a url"
    ✓ rejects URL with no hostname "https://"
    ✓ rejects URL that is 2049 characters long

  Error shape:
    ✓ error result has { valid: false, error: 'INVALID_URL', message: string }
    ✓ message is a non-empty human-readable string
    ✓ function never throws — wrap in try/catch, verify no throw for null, undefined, {}, []
```
