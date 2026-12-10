# TASK-013: Implement AnalyticsService

**Scenario**: Brownfield  
**Depends On**: TASK-012  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Implement `AnalyticsService` — the business logic layer for analytics. It has two responsibilities:

1. **Recording** a click event: extracting and transforming raw request data into an `AnalyticsEvent` and persisting it
2. **Aggregating** raw click events into the structured dashboard response

**File**: `backend/src/services/AnalyticsService.ts`

**Methods to implement:**

```typescript
class AnalyticsService {
  async recordClick(input: RecordClickInput): Promise<void>
  async getAggregatedAnalytics(code: string, linkItem: LinkItem): Promise<AggregatedAnalytics>
}
```

**Types:**
```typescript
interface RecordClickInput {
  code: string
  ip: string           // raw IP — will be hashed here
  userAgent: string
  referrer: string
  country: string
}

interface AggregatedAnalytics {
  code: string
  originalUrl: string
  createdAt: string
  expiresAt?: string
  totalClicks: number
  uniqueVisitors: number
  clicksByDay: Array<{ date: string; count: number }>
  topReferrers: Array<{ referrer: string; count: number }>
  deviceBreakdown: { mobile: number; desktop: number; tablet: number; bot: number }
  topCountries: Array<{ country: string; count: number }>
}
```

**recordClick logic:**
1. `hashIp(ip)` → `ipHash`
2. `parseDevice(userAgent)` → `deviceType`
3. Build SK: `CLICK#${new Date().toISOString()}#${generateCode().slice(0,6)}`
4. `AnalyticsRepository.recordClick(event)`

**getAggregatedAnalytics logic:**
1. `AnalyticsRepository.queryByCode(code)` → `events[]`
2. Compute:
   - `totalClicks` = `events.length`
   - `uniqueVisitors` = `new Set(events.map(e => e.ipHash)).size`
   - `clicksByDay` = group by `e.timestamp.slice(0, 10)`, sort ascending
   - `topReferrers` = group by `e.referrer || 'direct'`, sort desc, top 10
   - `deviceBreakdown` = count by `e.deviceType`
   - `topCountries` = group by `e.country || 'unknown'`, sort desc, top 10
3. Return `AggregatedAnalytics`

---

## Acceptance Criteria

- [ ] `recordClick` hashes the IP before storing (never stores raw IP)
- [ ] `recordClick` parses device type from User-Agent
- [ ] `recordClick` constructs correct `pk` and `sk` values
- [ ] `getAggregatedAnalytics` returns correct `totalClicks` count
- [ ] `getAggregatedAnalytics` returns correct `uniqueVisitors` (distinct IP hashes)
- [ ] `clicksByDay` is sorted chronologically ascending
- [ ] `topReferrers` limited to top 10, sorted by count descending
- [ ] `topCountries` limited to top 10, sorted by count descending
- [ ] `deviceBreakdown` has all four device type keys (zero if none)
- [ ] Empty referrer stored and displayed as `'direct'`
- [ ] No raw IP addresses anywhere in the output
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/services/AnalyticsService.test.ts`

Mock `AnalyticsRepository`, `hashIp`, `parseDevice`.

```
Describe: AnalyticsService.recordClick

  ✓ calls hashIp with the raw IP
  ✓ stores ipHash not raw IP in the event
  ✓ calls parseDevice with userAgent
  ✓ stores correct deviceType
  ✓ pk is "LINK#{code}"
  ✓ sk starts with "CLICK#"
  ✓ sk contains a timestamp
  ✓ calls AnalyticsRepository.recordClick with the constructed event
  ✓ stores referrer as empty string when not provided
  ✓ stores country as empty string when not provided

Describe: AnalyticsService.getAggregatedAnalytics

  With 10 click events (fixture data):
    ✓ totalClicks equals number of events
    ✓ uniqueVisitors counts distinct ipHash values
    ✓ clicksByDay groups correctly by date
    ✓ clicksByDay is sorted ascending by date
    ✓ topReferrers groups and sorts descending by count
    ✓ topReferrers limited to 10 entries
    ✓ empty referrer is mapped to "direct" in topReferrers
    ✓ deviceBreakdown has correct counts for each type
    ✓ deviceBreakdown keys present even when count is 0
    ✓ topCountries groups and sorts descending by count
    ✓ topCountries limited to 10 entries

  Edge cases:
    ✓ returns zeroed aggregation when events array is empty
    ✓ handles all events from same IP (uniqueVisitors = 1)
    ✓ handles all events on same day (clicksByDay has one entry)
    ✓ handles events with no country (mapped to "unknown")
```
