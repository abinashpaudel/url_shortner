# TASK-031: Integration Test — Analytics Recording and Aggregation

**Type**: Integration Test  
**Scenario**: Brownfield  
**Depends On**: TASK-014, TASK-015  
**Estimated Effort**: 2 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify that click events are correctly recorded in DynamoDB on each redirect, and that the analytics endpoint aggregates them accurately. This test proves the full brownfield scenario: the redirect handler writes events, and the analytics handler reads and aggregates them correctly against a real DynamoDB instance.

**Why integration test (not unit)?**
- Unit tests mock DynamoDB — they cannot verify that the `pk`/`sk` schema written by `recordClick` is correctly queried by `queryByCode`
- Must prove that multiple redirects accumulate in DynamoDB and are correctly counted
- Must prove aggregation logic (unique visitors, clicks by day, device breakdown) produces correct results when computed from real DynamoDB records
- Redirect latency impact of analytics write must be measured against real DynamoDB

**Test environment**: DynamoDB local  
**File**: `backend/src/__tests__/integration/analytics.integration.test.ts`

---

## Test Plan

```
Setup (beforeAll):
  - Assert DynamoDB local is running
  - Create url-links-test and url-analytics-test tables with correct schemas
  - Create GSI on url-analytics-test: code-timestamp-index

Teardown (afterAll):
  - Delete both test tables

Describe: Integration — Analytics Recording

  TC-014: Analytics event written on redirect
    Given: a valid short link
    When:  GET /{code} with headers:
             User-Agent: "Mozilla/5.0 (iPhone; ..."
             Referer: "https://twitter.com"
             CloudFront-Viewer-Country: "US"
             X-Forwarded-For: "1.2.3.4"
    Then:
      ✓ response status is 302
      ✓ exactly one item exists in url-analytics-test for LINK#{code}
      ✓ item.ipHash is a 64-char hex string (not "1.2.3.4")
      ✓ item.userAgent equals the sent User-Agent
      ✓ item.referrer equals "https://twitter.com"
      ✓ item.country equals "US"
      ✓ item.deviceType equals "mobile" (iPhone user agent)
      ✓ item.timestamp is a valid ISO 8601 string
      ✓ item.pk equals "LINK#{code}"
      ✓ item.sk starts with "CLICK#"

  TC-015: Analytics event NOT written on 404
    Given: code "nonexistent-code"
    When:  GET /nonexistent-code
    Then:
      ✓ response status is 404
      ✓ no items in url-analytics-test for LINK#nonexistent-code

  TC-016: Analytics event NOT written on 410 (expired link)
    Given: an expired link
    When:  GET /{expiredCode}
    Then:
      ✓ response status is 410
      ✓ no new analytics items written

  TC-017: clickCount incremented on redirect
    Given: a link with clickCount = 0
    When:  GET /{code} three times
    Then:
      ✓ DynamoDB url-links item.clickCount equals 3

  TC-018: Multiple redirects accumulate analytics events
    Given: a valid short link
    When:  GET /{code} five times with different User-Agents and IPs
    Then:
      ✓ exactly 5 items in url-analytics-test for LINK#{code}
      ✓ each item has a unique sk value

Describe: Integration — Analytics Aggregation

  TC-019: Analytics endpoint returns correct totals
    Given: 10 redirects recorded (5 from unique IPs, all on the same day)
    When:  GET /api/links/{code}/analytics with correct token
    Then:
      ✓ response status is 200
      ✓ totalClicks equals 10
      ✓ uniqueVisitors equals 5
      ✓ clicksByDay has exactly one entry for today
      ✓ clicksByDay[0].count equals 10

  TC-020: Analytics aggregates device types correctly
    Given: 3 mobile redirects, 2 desktop redirects
    When:  GET /api/links/{code}/analytics
    Then:
      ✓ deviceBreakdown.mobile equals 3
      ✓ deviceBreakdown.desktop equals 2
      ✓ deviceBreakdown.tablet equals 0
      ✓ deviceBreakdown.bot equals 0

  TC-021: Analytics aggregates referrers correctly
    Given: 4 clicks from "https://twitter.com", 3 direct, 2 from "https://google.com"
    When:  GET /api/links/{code}/analytics
    Then:
      ✓ topReferrers[0].referrer equals "https://twitter.com"
      ✓ topReferrers[0].count equals 4
      ✓ topReferrers contains entry for "direct" with count 3
      ✓ topReferrers sorted descending by count

  TC-022: Analytics returns empty aggregation for link with no clicks
    Given: a newly created link with zero redirects
    When:  GET /api/links/{code}/analytics with correct token
    Then:
      ✓ response status is 200
      ✓ totalClicks equals 0
      ✓ uniqueVisitors equals 0
      ✓ clicksByDay is empty array
      ✓ topReferrers is empty array
      ✓ deviceBreakdown all zeros
      ✓ topCountries is empty array

  TC-023: Redirect latency not degraded by analytics write
    Given: a valid short link
    When:  GET /{code} 10 times, measure response time
    Then:
      ✓ average response time is < 100ms (DynamoDB local — expected fast)
      ✓ p99 response time is < 200ms
      (This test documents baseline; in production the threshold is < 50ms p99 increase)
```
