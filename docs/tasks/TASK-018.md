# TASK-018: Implement Reserved Alias Blocklist

**Scenario**: Ambiguous — "Make the links more secure"  
**Depends On**: TASK-003  
**Estimated Effort**: 30 minutes  
**Status**: ⬜ Not Started

---

## Description

Define and enforce a blocklist of reserved words that cannot be used as custom aliases. Without this, a user could claim `api`, `health`, `admin`, etc. and intercept system routes or cause confusion.

**File modified**: `backend/src/services/ValidationService.ts`

The blocklist is already referenced in TASK-016's `validateAlias`. This task ensures it is:
1. Defined as a named, exported constant (testable in isolation)
2. Case-insensitive comparison (block `Admin`, `ADMIN`, `admin`)
3. Extensible (array, easy to add entries)
4. Documented with rationale for each entry

**Reserved words:**
```typescript
export const RESERVED_ALIASES = [
  'api',          // system route prefix
  'health',       // health check endpoint
  'static',       // potential static asset path
  'dashboard',    // frontend route
  'admin',        // administrative connotation
  'login',        // auth route (future)
  'logout',       // auth route (future)
  'favicon.ico',  // browser auto-request
  'robots.txt',   // crawler standard
  'sitemap.xml',  // SEO standard
  'www',          // subdomain confusion
  'mail',         // common subdomain
  'ftp',          // common subdomain
]
```

---

## Acceptance Criteria

- [ ] `RESERVED_ALIASES` exported as a constant array
- [ ] `validateAlias` checks against `RESERVED_ALIASES` case-insensitively
- [ ] `validateAlias('API')` → `ALIAS_RESERVED` (uppercase blocked)
- [ ] `validateAlias('Admin')` → `ALIAS_RESERVED` (mixed case blocked)
- [ ] `validateAlias('api')` → `ALIAS_RESERVED`
- [ ] `validateAlias('mylink')` → valid (not in blocklist)
- [ ] Adding a new word to `RESERVED_ALIASES` automatically blocks it without code changes elsewhere

---

## Unit Tests to Write

**File**: `backend/src/__tests__/services/ValidationService.test.ts` (extend existing)

```
Describe: validateAlias — reserved words

  ✓ blocks every word in RESERVED_ALIASES array
  ✓ blocks reserved words regardless of case (API, Api, api all blocked)
  ✓ returns error code ALIAS_RESERVED (not INVALID_ALIAS) for reserved words
  ✓ does not block words that merely contain a reserved word (e.g. "myapi" is allowed)
  ✓ RESERVED_ALIASES is exported and contains at least 10 entries
```
