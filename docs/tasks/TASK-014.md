# TASK-014: Integrate Analytics Recording into Redirect Handler

**Scenario**: Brownfield  
**Depends On**: TASK-008, TASK-013  
**Estimated Effort**: 1 hour  
**Status**: ✅ Complete

---

## Description

Modify the existing `GET /{code}` redirect handler (created in TASK-008) to record an analytics event on every successful redirect. This is a brownfield change to an existing, working handler.

**Key constraint**: The analytics write must NEVER block or delay the 302 redirect response. If the analytics write fails for any reason, the redirect must still succeed. The user experience of clicking a link cannot be degraded by analytics infrastructure.

**Files modified**:
- `backend/src/handlers/redirectLink.ts` — add analytics recording after resolving link

**Implementation approach:**

The handler should:
1. Resolve the link (unchanged from TASK-008)
2. If not found or expired, return error (unchanged)
3. If found:
   a. Build `RecordClickInput` from request headers
   b. Call `AnalyticsService.recordClick(input)` and `LinkService.incrementClickCount(code)` in parallel
   c. Await both, capped at 1000 ms, catching and logging every error
   d. Return `302 Found`

> **Revised during implementation.** This task originally specified fire-and-forget (do not await). That loses data on Lambda: the execution environment is frozen as soon as the handler returns, so un-awaited writes are suspended and lost if the environment is not reused. The writes are now awaited in parallel with a cap (200 ms at first, raised to 1000 ms in TASK-022 after measuring cold-start writes on Lambda), which keeps the original intent (tracking never breaks or noticeably slows a redirect) at a cost of ~5–10 ms. See ASSUMPTIONS.md A2. The counter is incremented through `LinkService` rather than `LinkRepository` so the handler does not reach past the service layer.

**Headers to extract:**
| Field | Header |
|-------|--------|
| `ip` | `X-Forwarded-For` (first value) |
| `userAgent` | `User-Agent` |
| `referrer` | `Referer` |
| `country` | `CloudFront-Viewer-Country` |

---

## Acceptance Criteria

- [x] Redirect handler still returns `302` with correct `Location` header
- [x] `AnalyticsService.recordClick` is called on every successful redirect
- [x] The click counter is incremented on every successful redirect (via `LinkService.incrementClickCount`)
- [x] Analytics writes run in parallel and are awaited with a 1000 ms cap *(revised from "NOT awaited"; see note above)*
- [x] A failure in `AnalyticsService.recordClick` does NOT cause the redirect to return a non-302 status
- [x] A failure in `incrementClickCount` does NOT cause the redirect to return a non-302 status
- [x] `NOT_FOUND` and `EXPIRED` paths do NOT trigger analytics recording
- [x] All four header values (`ip`, `userAgent`, `referrer`, `country`) are extracted and passed to `recordClick`
- [x] No `any` types

---

## Unit Tests to Write

**File**: Update `backend/src/__tests__/handlers/redirectLink.test.ts`

Add the following test cases to the existing test file (do not duplicate existing tests):

```
Describe: GET /{code} — analytics integration (added in TASK-014)

  ✓ calls AnalyticsService.recordClick on successful redirect
  ✓ passes correct ip (from X-Forwarded-For first value) to recordClick
  ✓ passes User-Agent header to recordClick
  ✓ passes Referer header to recordClick
  ✓ passes CloudFront-Viewer-Country header to recordClick
  ✓ passes empty string for country when CloudFront-Viewer-Country header absent
  ✓ passes empty string for referrer when Referer header absent
  ✓ calls LinkRepository.incrementClickCount with the resolved code
  ✓ still returns 302 when AnalyticsService.recordClick rejects (simulated failure)
  ✓ still returns 302 when incrementClickCount rejects (simulated failure)
  ✓ does NOT call AnalyticsService.recordClick when code is NOT_FOUND
  ✓ does NOT call AnalyticsService.recordClick when code is EXPIRED
```
