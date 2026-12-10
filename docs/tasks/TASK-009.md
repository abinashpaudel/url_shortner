# TASK-009: Implement DELETE /api/links/{code} Handler

**Scenario**: Greenfield  
**Depends On**: TASK-006  
**Estimated Effort**: 1 hour  
**Status**: ⬜ Not Started

---

## Description

Implement the delete link handler. This endpoint allows the original link creator to delete their short link by presenting the management token they received at creation time.

**Files**:
- `backend/src/handlers/deleteLink.ts` — handler function
- Update `backend/src/routes/links.ts` — add DELETE route

**Handler responsibilities:**
1. Extract `code` from path parameter
2. Extract management token from `x-management-token` request header
3. If header is absent: return `401`
4. Call `LinkService.deleteLink(code, token)`
5. On success: return `204 No Content` with empty body
6. On `NOT_FOUND` AppError: return `404`
7. On `UNAUTHORIZED` AppError: return `401`

---

## Acceptance Criteria

- [ ] `DELETE /api/links/{code}` with correct token returns `204` with empty body
- [ ] `DELETE /api/links/{code}` with missing `x-management-token` header returns `401`
- [ ] `DELETE /api/links/{code}` with wrong token returns `401`
- [ ] `DELETE /api/links/{unknownCode}` returns `404`
- [ ] `204` response has no body
- [ ] Error responses include `requestId`
- [ ] No business logic in handler
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/handlers/deleteLink.test.ts`

Mock `LinkService`.

```
Describe: DELETE /api/links/{code}

  Success:
    ✓ returns 204 when LinkService.deleteLink resolves
    ✓ 204 response body is empty
    ✓ calls LinkService.deleteLink with correct code and token

  Auth:
    ✓ returns 401 when x-management-token header is missing
    ✓ returns 401 when x-management-token header is empty string
    ✓ returns 401 when LinkService throws UNAUTHORIZED AppError

  Not found:
    ✓ returns 404 when LinkService throws NOT_FOUND AppError

  Unexpected error:
    ✓ returns 500 with no internal details when LinkService throws unexpectedly
```
