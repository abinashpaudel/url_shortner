# TASK-008: Implement GET /{code} Redirect Handler

**Scenario**: Greenfield  
**Depends On**: TASK-006  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement the redirect handler — the most latency-sensitive and highest-traffic path in the entire system. When a user visits a short URL, this handler resolves the code, and returns an HTTP 302 to the original URL.

**Files**:
- `backend/src/handlers/redirectLink.ts` — handler function
- `backend/src/routes/redirect.ts` — Hono route registration

**Handler responsibilities:**
1. Extract `code` from the URL path parameter
2. Call `LinkService.resolveLink(code)`
3. If `NOT_FOUND`: return `404` JSON
4. If `EXPIRED`: return `410 Gone` JSON
5. If found: return `302 Found` with `Location` header and `Cache-Control: no-store`
6. Analytics recording (added in TASK-014 — not part of this task)

**Critical requirements:**
- Response must include `Cache-Control: no-store` to prevent browser and CDN caching of the redirect
- HTTP status must be `302` (not 301) — see ASSUMPTIONS.md RD1
- The `Location` header value must be the exact `originalUrl` stored — no transformation

---

## Acceptance Criteria

- [ ] `GET /{validCode}` returns `302` with `Location: {originalUrl}`
- [ ] `302` response includes `Cache-Control: no-store`
- [ ] `GET /{unknownCode}` returns `404` with JSON error body
- [ ] `GET /{expiredCode}` returns `410` with JSON error body
- [ ] Status is `302` not `301`
- [ ] `Location` header is the exact original URL including query string and fragment
- [ ] Error responses include `requestId`
- [ ] No business logic in handler — only delegates to `LinkService`
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/handlers/redirectLink.test.ts`

Mock `LinkService`.

```
Describe: GET /{code}

  Redirect (happy path):
    ✓ returns 302 when LinkService returns { found: true }
    ✓ Location header matches originalUrl exactly
    ✓ response includes Cache-Control: no-store
    ✓ status is 302, not 301
    ✓ preserves query strings in originalUrl
    ✓ preserves URL fragments in originalUrl

  Not found:
    ✓ returns 404 when LinkService returns { found: false, reason: 'NOT_FOUND' }
    ✓ 404 body is JSON with { error: 'NOT_FOUND', message, requestId }

  Expired:
    ✓ returns 410 when LinkService returns { found: false, reason: 'EXPIRED' }
    ✓ 410 body is JSON with { error: 'EXPIRED', message, requestId }

  Code extraction:
    ✓ passes code from path param to LinkService.resolveLink
    ✓ handles code with hyphens and underscores (custom aliases)

  Unexpected error:
    ✓ returns 500 with opaque message when LinkService throws unexpectedly
    ✓ 500 response does not include stack trace
```
