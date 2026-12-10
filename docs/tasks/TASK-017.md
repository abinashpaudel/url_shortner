# TASK-017: Implement Management Token Hash Storage and Verification

**Scenario**: Ambiguous — "Make the links more secure"  
**Depends On**: TASK-004, TASK-005  
**Estimated Effort**: 1 hour  
**Status**: ⬜ Not Started

---

## Description

Ensure the management token security model is correctly implemented end-to-end:
- Raw token is NEVER stored in DynamoDB
- Only `SHA-256(token)` is stored as `managementTokenHash`
- Verification compares `hashToken(presented)` against `stored hash`
- No timing oracle (constant-time comparison)

This task audits and hardens what was started in TASK-004/TASK-005/TASK-006, treating it as the security scenario deliverable.

**Files to review and harden:**
- `backend/src/utils/tokenGenerator.ts` — ensure `hashToken` is correct
- `backend/src/repositories/LinkRepository.ts` — ensure raw token is never written
- `backend/src/services/LinkService.ts` — ensure only hash is passed to repository
- `backend/src/handlers/getAnalytics.ts` — ensure hash comparison, not plain equality
- `backend/src/handlers/deleteLink.ts` — same

**Constant-time comparison:**

Plain `===` on strings is not constant-time in JavaScript — it short-circuits on the first mismatched character, creating a timing oracle. Use Node's `crypto.timingSafeEqual` for token hash comparison:

```typescript
import { timingSafeEqual, createHash } from 'crypto'

function verifyToken(presented: string, storedHash: string): boolean {
  const presentedHash = createHash('sha256').update(presented).digest()
  const storedHashBuf  = Buffer.from(storedHash, 'hex')
  if (presentedHash.length !== storedHashBuf.length) return false
  return timingSafeEqual(presentedHash, storedHashBuf)
}
```

Export `verifyToken` from `tokenGenerator.ts`.

---

## Acceptance Criteria

- [ ] `LinkRepository.create` does NOT accept a raw token parameter — only `managementTokenHash`
- [ ] `LinkService.createLink` calls `hashToken(rawToken)` and passes only the hash to repository
- [ ] `LinkService.createLink` returns raw `managementToken` in result (shown to user) but NEVER the hash
- [ ] Token verification in `getAnalytics` and `deleteLink` uses `verifyToken` (constant-time), not `===`
- [ ] `verifyToken(rawToken, storedHash)` returns `true` for a correct token
- [ ] `verifyToken(wrongToken, storedHash)` returns `false`
- [ ] `verifyToken` uses `crypto.timingSafeEqual`
- [ ] DynamoDB item in url-links table has `managementTokenHash` field (not `managementToken`)
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/utils/tokenGenerator.test.ts` (extend existing)

```
Describe: verifyToken

  ✓ returns true when presented token hashes to stored hash
  ✓ returns false when presented token is wrong
  ✓ returns false for empty string token
  ✓ returns false when storedHash is manipulated (one char changed)
  ✓ uses timingSafeEqual (mock crypto.timingSafeEqual, verify it is called)
  ✓ does not throw for any string input

Describe: token storage contract (integration-style unit tests with mock repo)

  ✓ LinkService.createLink stores managementTokenHash (hash), not managementToken (raw)
  ✓ LinkService.createLink returns raw managementToken in CreateLinkResult
  ✓ verifyToken called in deleteLink handler (not ===)
  ✓ verifyToken called in getAnalytics handler (not ===)
```
