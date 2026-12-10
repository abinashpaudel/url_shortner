# TASK-007: Implement POST /api/links Handler

**Scenario**: Greenfield  
**Depends On**: TASK-006  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement the `createLinkHandler` and wire it to `POST /api/links`. This handler is the HTTP boundary: it parses the request, calls `LinkService.createLink()`, and maps the result or error to the correct HTTP response. No business logic lives here.

**Files**:
- `backend/src/handlers/createLink.ts` — handler function
- `backend/src/routes/links.ts` — Hono route registration

**Request shape:**
```json
{
  "url": "https://example.com/long/path",
  "customAlias": "my-link",
  "expiresAt": "2025-12-31T23:59:59Z"
}
```

**Handler responsibilities:**
1. Parse and validate request body shape (presence of `url` field — not content validation, that's `ValidationService`)
2. Extract client IP from `X-Forwarded-For` header (first IP in list)
3. Call `LinkService.createLink(input)`
4. On success: return `201 Created` with `CreateLinkResult` JSON
5. On `AppError`: map error code to correct HTTP status (see table below)
6. On unexpected error: return `500` with opaque message (no stack trace)

**Error code → HTTP status mapping:**
| AppError Code | HTTP Status |
|--------------|------------|
| `INVALID_URL` | 400 |
| `INVALID_ALIAS` | 400 |
| `ALIAS_RESERVED` | 400 |
| `EXPIRY_IN_PAST` | 422 |
| `ALIAS_TAKEN` | 409 |
| `CODE_COLLISION` | 409 |

---

## Acceptance Criteria

- [ ] `POST /api/links` with valid body returns `201` with correct JSON shape
- [ ] Response body contains `code`, `shortUrl`, `originalUrl`, `managementToken`, `createdAt`
- [ ] `POST /api/links` with no `url` field returns `400`
- [ ] `POST /api/links` with invalid URL returns `400` with `{ "error": "INVALID_URL" }`
- [ ] `POST /api/links` with past expiry returns `422`
- [ ] `POST /api/links` with taken alias returns `409`
- [ ] Error responses include `requestId` field
- [ ] `Content-Type: application/json` on all responses
- [ ] Handler does not contain URL validation logic (delegates to `LinkService`)
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/handlers/createLink.test.ts`

Mock `LinkService`. Use Hono's test utilities to send requests.

```
Describe: POST /api/links

  Success:
    ✓ returns 201 with correct response shape
    ✓ response includes managementToken
    ✓ response Content-Type is application/json
    ✓ passes url, customAlias, expiresAt from body to LinkService.createLink

  Request parsing:
    ✓ returns 400 when body is missing url field
    ✓ returns 400 when body is not valid JSON
    ✓ returns 400 when body is empty
    ✓ extracts X-Forwarded-For first IP as creatorIp
    ✓ handles missing X-Forwarded-For gracefully (uses fallback IP)

  Error mapping:
    ✓ INVALID_URL AppError → 400 response
    ✓ INVALID_ALIAS AppError → 400 response
    ✓ ALIAS_RESERVED AppError → 400 response
    ✓ EXPIRY_IN_PAST AppError → 422 response
    ✓ ALIAS_TAKEN AppError → 409 response
    ✓ CODE_COLLISION AppError → 409 response
    ✓ Unexpected error (not AppError) → 500 response with no stack trace
    ✓ All error responses include { error: string, message: string, requestId: string }
```
