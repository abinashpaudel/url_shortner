# TASK-014: Integrate Analytics Recording into Redirect Handler

**Scenario**: Brownfield  
**Depends On**: TASK-008, TASK-013  
**Estimated Effort**: 1 hour  
**Status**: ⬜ Not Started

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
   b. Call `AnalyticsService.recordClick(input)` — do NOT await (fire-and-forget)
   c. Also call `LinkRepository.incrementClickCount(code)` — do NOT await
   d. Immediately return `302 Found`

The fire-and-forget is intentional. Under Lambda's execution model, in-flight promises typically complete before the function freezes after returning the response. The acceptable trade-off (losing <0.1% of events) is documented in ASSUMPTIONS.md (A2).

**Headers to extract:**
| Field | Header |
|-------|--------|
| `ip` | `X-Forwarded-For` (first value) |
| `userAgent` | `User-Agent` |
| `referrer` | `Referer` |
| `country` | `CloudFront-Viewer-Country` |

---

## Acceptance Criteria

- [ ] Redirect handler still returns `302` with correct `Location` header
- [ ] `AnalyticsService.recordClick` is called on every successful redirect
- [ ] `LinkRepository.incrementClickCount` is called on every successful redirect
- [ ] Analytics call is NOT awaited (fire-and-forget)
- [ ] A failure in `AnalyticsService.recordClick` does NOT cause the redirect to return a non-302 status
- [ ] A failure in `incrementClickCount` does NOT cause the redirect to return a non-302 status
- [ ] `NOT_FOUND` and `EXPIRED` paths do NOT trigger analytics recording
- [ ] All four header values (`ip`, `userAgent`, `referrer`, `country`) are extracted and passed to `recordClick`
- [ ] No `any` types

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
