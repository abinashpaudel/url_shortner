# TASK-003: Implement Short Code Generator

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 1 hour  
**Status**: ⬜ Not Started

---

## Description

Implement `generateCode()` in `backend/src/utils/codeGenerator.ts`. This utility generates a random 6-character alphanumeric short code from the character set `[a-zA-Z0-9]` (62 characters → ~56.8 billion combinations).

This is a pure utility function — no I/O, no DynamoDB. The collision-retry logic lives in `LinkService` (TASK-006), not here.

**File**: `backend/src/utils/codeGenerator.ts`

**Requirements:**
- Use `crypto.randomBytes` (Node.js built-in) — do NOT use `Math.random()` which is not cryptographically random
- Output must be exactly 6 characters
- Output must only contain characters from `[a-zA-Z0-9]`
- Function must be synchronous
- Must be stateless and have no side effects

```typescript
export function generateCode(): string
```

---

## Acceptance Criteria

- [ ] Returns a string of exactly 6 characters
- [ ] All characters are in `[a-zA-Z0-9]`
- [ ] Uses `crypto.randomBytes`, not `Math.random()`
- [ ] Two consecutive calls return different values (probabilistic — test with 1000 calls, assert all unique)
- [ ] Function is synchronous
- [ ] No `any` types
- [ ] Exported correctly from `codeGenerator.ts`

---

## Unit Tests to Write

**File**: `backend/src/__tests__/utils/codeGenerator.test.ts`

```
Describe: generateCode

  Output format:
    ✓ returns a string
    ✓ returns exactly 6 characters
    ✓ only contains characters matching /^[a-zA-Z0-9]{6}$/
    ✓ never returns empty string

  Randomness:
    ✓ generates 1000 codes with no duplicates (collision test)
    ✓ does not always return the same value (call twice, assert not equal)

  Character distribution (statistical):
    ✓ in 10,000 generated codes, all 62 characters appear at least once
      (guards against accidental character set truncation)

  Safety:
    ✓ does not throw when called with no arguments
    ✓ does not use Math.random (mock crypto.randomBytes, verify it is called)
```
