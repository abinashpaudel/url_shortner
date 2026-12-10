# TASK-012: Implement DynamoDB AnalyticsRepository

**Scenario**: Brownfield  
**Depends On**: TASK-001  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement `AnalyticsRepository` — the data access layer for the `url-analytics` DynamoDB table. This repository handles writing individual click events and querying all events for a given short code.

**File**: `backend/src/repositories/AnalyticsRepository.ts`

**Methods to implement:**

```typescript
class AnalyticsRepository {
  async recordClick(event: AnalyticsEvent): Promise<void>
  async queryByCode(code: string): Promise<AnalyticsEvent[]>
}
```

**AnalyticsEvent type** (defined in `backend/src/types/analytics.ts`):
```typescript
interface AnalyticsEvent {
  pk: string         // "LINK#{code}"
  sk: string         // "CLICK#{ISO8601}#{6-char-random}"
  timestamp: string  // ISO 8601
  ipHash: string     // SHA-256 of visitor IP
  userAgent: string  // Raw User-Agent
  deviceType: string // "mobile" | "tablet" | "desktop" | "bot"
  referrer: string   // Referer header or ""
  country: string    // CloudFront-Viewer-Country or ""
}
```

**Implementation notes:**
- Table name from `process.env.ANALYTICS_TABLE`
- `recordClick`: simple `PutCommand` — no condition expression needed (SK guarantees uniqueness)
- `queryByCode`: `QueryCommand` with `KeyConditionExpression: 'pk = :pk'`, paginate using `LastEvaluatedKey` until all results fetched. DynamoDB Query returns max 1MB per call.
- DynamoDB client is a module-level singleton (can share the same DocumentClient instance as `LinkRepository`)

---

## Acceptance Criteria

- [ ] `recordClick` calls `PutCommand` with correct `TableName` and `Item`
- [ ] `queryByCode` queries with `pk = "LINK#{code}"`
- [ ] `queryByCode` paginates — does not stop at first 1MB page
- [ ] `queryByCode` returns empty array for a code with no events (not null, not throws)
- [ ] Table name from environment variable, not hardcoded
- [ ] `AnalyticsEvent` type defined in `src/types/analytics.ts`
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/repositories/AnalyticsRepository.test.ts`

Mock DynamoDB DocumentClient.

```
Describe: AnalyticsRepository

  recordClick:
    ✓ calls PutCommand with correct TableName
    ✓ stores all AnalyticsEvent fields
    ✓ does not throw on success
    ✓ propagates DynamoDB errors

  queryByCode:
    ✓ queries with pk = "LINK#{code}"
    ✓ returns array of AnalyticsEvent objects
    ✓ returns empty array when no items found
    ✓ paginates: makes second QueryCommand when LastEvaluatedKey is present
    ✓ combines results from multiple pages into single array
    ✓ stops paginating when LastEvaluatedKey is absent
    ✓ maps DynamoDB items to AnalyticsEvent shape correctly
```
