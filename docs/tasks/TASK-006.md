# TASK-006: Implement LinkService

**Scenario**: Greenfield  
**Depends On**: TASK-002, TASK-003, TASK-004, TASK-005  
**Estimated Effort**: 3 hours  
**Status**: ⬜ Not Started

---

## Description

Implement `LinkService` — the core business logic layer that orchestrates URL creation, resolution, and deletion. This service sits between the HTTP handlers and the repository/utility layers. It contains all business rules; handlers should contain no business logic.

**File**: `backend/src/services/LinkService.ts`

**Methods to implement:**

```typescript
class LinkService {
  async createLink(input: CreateLinkInput): Promise<CreateLinkResult>
  async resolveLink(code: string): Promise<ResolveResult>
  async deleteLink(code: string, token: string): Promise<void>
}
```

**Types** (defined in `backend/src/types/link.ts`):

```typescript
interface CreateLinkInput {
  url: string
  customAlias?: string
  expiresAt?: string        // ISO 8601 string from request
  creatorIp: string
}

interface CreateLinkResult {
  code: string
  shortUrl: string
  originalUrl: string
  expiresAt?: string
  managementToken: string   // raw token — returned to caller, never stored
  createdAt: string
}

type ResolveResult =
  | { found: true;   originalUrl: string }
  | { found: false;  reason: 'NOT_FOUND' | 'EXPIRED' }
```

**createLink logic:**
1. `ValidationService.validateUrl(url)` → throw `AppError('INVALID_URL')` if invalid
2. If `customAlias`: `ValidationService.validateAlias(alias)` → throw `AppError('INVALID_ALIAS' | 'ALIAS_RESERVED')` if invalid
3. If `expiresAt`: parse and assert it is in the future → throw `AppError('EXPIRY_IN_PAST')` if not
4. Determine code: use `customAlias` if provided, else `generateCode()` with up to 3 collision retries
5. `generateToken()` → raw token; `hashToken(rawToken)` → stored hash
6. `hashIp(creatorIp)` → creatorIpHash
7. `LinkRepository.create(item)` — if collision on random code, retry; if collision on custom alias, throw `AppError('ALIAS_TAKEN')`
8. Return `CreateLinkResult` including raw `managementToken`

**resolveLink logic:**
1. `LinkRepository.getByCode(code)` → if null, return `{ found: false, reason: 'NOT_FOUND' }`
2. If `item.expiresAt` and `item.expiresAt < Date.now() / 1000` → return `{ found: false, reason: 'EXPIRED' }`
3. Return `{ found: true, originalUrl: item.originalUrl }`

**deleteLink logic:**
1. `LinkRepository.getByCode(code)` → throw `AppError('NOT_FOUND')` if null
2. `hashToken(token) === item.managementTokenHash` → throw `AppError('UNAUTHORIZED')` if mismatch
3. `LinkRepository.delete(code)`

---

## Acceptance Criteria

- [ ] `createLink` with valid URL returns a `CreateLinkResult` with all fields populated
- [ ] `createLink` with invalid URL throws `AppError` with code `'INVALID_URL'`
- [ ] `createLink` with invalid alias throws `AppError` with code `'INVALID_ALIAS'`
- [ ] `createLink` with reserved alias throws `AppError` with code `'ALIAS_RESERVED'`
- [ ] `createLink` with past expiry throws `AppError` with code `'EXPIRY_IN_PAST'`
- [ ] `createLink` with taken custom alias throws `AppError` with code `'ALIAS_TAKEN'`
- [ ] `createLink` retries random code generation up to 3 times on collision, then throws `'CODE_COLLISION'`
- [ ] `resolveLink` returns `NOT_FOUND` for unknown codes
- [ ] `resolveLink` returns `EXPIRED` for a code with past `expiresAt`
- [ ] `resolveLink` returns `{ found: true }` for a valid, non-expired code
- [ ] `deleteLink` with correct token calls `LinkRepository.delete`
- [ ] `deleteLink` with wrong token throws `AppError` with code `'UNAUTHORIZED'`
- [ ] `deleteLink` for unknown code throws `AppError` with code `'NOT_FOUND'`
- [ ] Raw management token is returned in `CreateLinkResult` but NOT stored in DynamoDB (hash is stored)
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/services/LinkService.test.ts`

Mock `LinkRepository`, `ValidationService`, `generateCode`, `generateToken`, `hashToken`, `hashIp`.

```
Describe: LinkService.createLink

  Happy path:
    ✓ calls ValidationService.validateUrl with the provided URL
    ✓ calls generateCode when no customAlias provided
    ✓ calls generateToken and hashToken
    ✓ calls hashIp with creatorIp
    ✓ calls LinkRepository.create with hashed token (not raw)
    ✓ returns CreateLinkResult with raw managementToken
    ✓ returned managementToken matches what generateToken returned
    ✓ shortUrl contains the generated code

  Custom alias:
    ✓ calls ValidationService.validateAlias when customAlias provided
    ✓ uses customAlias as code (does not call generateCode)
    ✓ throws ALIAS_TAKEN when repository throws ConditionalCheckFailed

  Expiry:
    ✓ accepts valid future ISO 8601 expiresAt
    ✓ throws EXPIRY_IN_PAST when expiresAt is in the past
    ✓ throws EXPIRY_IN_PAST when expiresAt is right now (boundary)
    ✓ converts ISO 8601 expiresAt to Unix epoch for DynamoDB TTL

  Collision retry:
    ✓ retries generateCode when first code collides (mocked to collide twice then succeed)
    ✓ throws CODE_COLLISION after 3 consecutive collisions

  Validation failure:
    ✓ throws INVALID_URL when ValidationService returns invalid
    ✓ does not call LinkRepository if URL is invalid

Describe: LinkService.resolveLink

  ✓ returns { found: true, originalUrl } for a valid non-expired link
  ✓ returns { found: false, reason: 'NOT_FOUND' } when repository returns null
  ✓ returns { found: false, reason: 'EXPIRED' } when expiresAt is in the past
  ✓ returns { found: true } when expiresAt is in the future
  ✓ returns { found: true } when expiresAt is null/absent (no expiry)

Describe: LinkService.deleteLink

  ✓ calls LinkRepository.delete when token matches
  ✓ throws NOT_FOUND when code does not exist
  ✓ throws UNAUTHORIZED when token hash does not match
  ✓ does not call delete if token is wrong
```
