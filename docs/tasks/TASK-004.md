# TASK-004: Implement Management Token Generator

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 30 minutes  
**Status**: ⬜ Not Started

---

## Description

Implement two functions in `backend/src/utils/tokenGenerator.ts`:

1. `generateToken()` — produces a UUID v4 string to give to the link creator
2. `hashToken(token: string)` — produces a SHA-256 hex digest of the token for storage in DynamoDB

The raw token is shown to the user **once** at link creation and never stored. Only the hash is persisted. When the user later presents their token for authentication, `hashToken(presented)` is compared against the stored hash.

**File**: `backend/src/utils/tokenGenerator.ts`

```typescript
export function generateToken(): string       // returns UUID v4
export function hashToken(token: string): string  // returns SHA-256 hex
```

**Implementation notes:**
- `generateToken`: use `crypto.randomUUID()` (Node 14.17+, available in Node 20)
- `hashToken`: use `crypto.createHash('sha256').update(token).digest('hex')`
- Both functions are synchronous and pure

---

## Acceptance Criteria

- [ ] `generateToken()` returns a valid UUID v4 format (`xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx`)
- [ ] Two consecutive `generateToken()` calls return different values
- [ ] `hashToken('hello')` returns `'2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824'` (known SHA-256 of "hello")
- [ ] `hashToken` is deterministic — same input always produces same output
- [ ] `hashToken` output is always 64 hex characters (SHA-256 = 256 bits = 32 bytes = 64 hex chars)
- [ ] Neither function throws for valid inputs
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/utils/tokenGenerator.test.ts`

```
Describe: generateToken
  ✓ returns a string
  ✓ matches UUID v4 regex: /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  ✓ two calls return different values
  ✓ 1000 calls produce no duplicates

Describe: hashToken
  ✓ returns a 64-character hex string for any input
  ✓ produces known SHA-256 hash for "hello"
  ✓ produces known SHA-256 hash for a UUID
  ✓ same input always produces the same hash (deterministic)
  ✓ different inputs produce different hashes
  ✓ does not throw for empty string input
  ✓ output matches /^[0-9a-f]{64}$/
```
