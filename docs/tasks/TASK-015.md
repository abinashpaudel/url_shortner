# TASK-015: Implement GET /api/links/{code}/analytics Handler

**Scenario**: Brownfield  
**Depends On**: TASK-013  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement the analytics dashboard API endpoint. This endpoint returns aggregated click analytics for a specific short link, gated by the management token.

**Files**:
- `backend/src/handlers/getAnalytics.ts` — handler function
- `backend/src/routes/analytics.ts` — Hono route registration

**Handler responsibilities:**
1. Extract `code` from path parameter
2. Extract management token from `x-management-token` header → `401` if absent
3. `LinkRepository.getByCode(code)` → `404` if not found
4. `hashToken(token) === linkItem.managementTokenHash` → `401` if mismatch
5. `AnalyticsService.getAggregatedAnalytics(code, linkItem)`
6. Return `200` with `AggregatedAnalytics` JSON

---

## Acceptance Criteria

- [ ] `GET /api/links/{code}/analytics` with correct token returns `200` with aggregated data
- [ ] Returns `401` when `x-management-token` header is missing
- [ ] Returns `401` when token is incorrect
- [ ] Returns `404` when code does not exist
- [ ] Response matches `AggregatedAnalytics` shape (all fields present)
- [ ] Token validation uses hash comparison (not plain string equality)
- [ ] Error responses include `requestId`
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/handlers/getAnalytics.test.ts`

Mock `LinkRepository`, `AnalyticsService`, `hashToken`.

```
Describe: GET /api/links/{code}/analytics

  Success:
    ✓ returns 200 with AggregatedAnalytics body
    ✓ response includes all required fields
    ✓ calls AnalyticsService.getAggregatedAnalytics with correct code and linkItem

  Auth:
    ✓ returns 401 when x-management-token header is absent
    ✓ returns 401 when token hash does not match stored hash
    ✓ accepts correct token (hash matches)

  Not found:
    ✓ returns 404 when code does not exist

  Token handling:
    ✓ calls hashToken with the presented token before comparison
    ✓ compares hashToken(presented) against item.managementTokenHash
    ✓ does not compare raw tokens directly

  Unexpected error:
    ✓ returns 500 with no internal details on unexpected error
```
