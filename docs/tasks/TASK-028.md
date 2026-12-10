# TASK-028: Implement Analytics Dashboard Page

**Scenario**: Frontend  
**Depends On**: TASK-026  
**Estimated Effort**: 3 hours  
**Status**: ✅ Complete

---

## Description

Implement the Analytics Dashboard page (`/analytics/:code`). This page is token-gated — if the user arrives without a management token (e.g. by direct URL), they are shown a token input form first. Once a valid token is provided, the full dashboard renders.

**Files:**
- `frontend/src/pages/AnalyticsPage.tsx`
- `frontend/src/components/analytics/SummaryCards.tsx`
- `frontend/src/components/analytics/ClicksChart.tsx`
- `frontend/src/components/analytics/ReferrersChart.tsx`
- `frontend/src/components/analytics/DevicePieChart.tsx`
- `frontend/src/components/analytics/CountryTable.tsx`
- `frontend/src/components/shared/TokenGate.tsx`

**AnalyticsPage behaviour:**
1. Read `code` from `useParams()`
2. Check React Router location state for `managementToken` (passed from ResultCard)
3. If no token in state, show `TokenGate` (a form asking the user to enter their token)
4. Once token is available (from state or input), call `useAnalytics(code, token)`
5. Show `LoadingSpinner` while fetching
6. Show `ErrorMessage` on error (401 → "Invalid token", 404 → "Link not found")
7. On success: render dashboard components
8. Include a Delete button — on click show confirmation dialog → call `useDeleteLink` → on success show "Link deleted" message

**Dashboard components:**

| Component | Chart type | Data field |
|-----------|-----------|-----------|
| `SummaryCards` | Stat cards | `totalClicks`, `uniqueVisitors` |
| `ClicksChart` | Recharts LineChart | `clicksByDay` |
| `ReferrersChart` | Recharts BarChart (horizontal) | `topReferrers` |
| `DevicePieChart` | Recharts PieChart | `deviceBreakdown` |
| `CountryTable` | Sorted HTML table | `topCountries` |

**Token gate:**
- Simple form with a password-type input (token is sensitive)
- On submit, attempt `useAnalytics` — if 401, show "Invalid token" error
- Token stays in React state only (not URL, not localStorage)

---

## Implementation Notes

- After reading the token from router state, the page **replaces the history entry with empty state**, so the token is not kept in browser history. A reload asks for the token again.
- A wrong token (401) returns to the token gate with "Invalid token" so the user can retry without leaving the page.
- The dashboard also shows the short URL with a copy button and a **Refresh** button; charts show "No clicks yet" when empty; country codes are shown with their names (`Intl.DisplayNames`) and share of clicks.
- Delete uses an inline confirmation (`role="alertdialog"`) instead of `window.confirm`, so it is testable and styled.
- Clicks by day are grouped by UTC date (the API groups by UTC); the chart title says so.

## Acceptance Criteria

- [x] Page renders at `/analytics/:code`
- [x] Shows `TokenGate` when no token is in router state
- [x] Token passed via router state bypasses the gate
- [x] Token input is `type="password"` (not plain text)
- [x] All five dashboard components render with data
- [x] `ClicksChart` renders a line chart with dates on x-axis
- [x] `ReferrersChart` renders a horizontal bar chart
- [x] `DevicePieChart` renders a pie chart
- [x] `CountryTable` renders a table sorted by count descending
- [x] 401 error shows "Invalid token" message
- [x] 404 error shows "Link not found" message
- [x] Delete button triggers confirmation before deleting
- [x] After delete, user sees confirmation and dashboard is cleared
- [x] Token is NOT present in the page URL at any point
- [x] No `any` types

---

## Unit Tests to Write

**File**: `frontend/src/__tests__/pages/AnalyticsPage.test.tsx`

Use Vitest + React Testing Library + msw.

```
Describe: AnalyticsPage

  Token gate:
    ✓ shows token input form when no token in router state
    ✓ does not call useAnalytics when no token provided
    ✓ bypasses gate when token is in router location state

  Loading / error states:
    ✓ shows loading spinner while analytics query is in flight
    ✓ shows "Invalid token" message on 401 response
    ✓ shows "Link not found" message on 404 response

  Dashboard rendering:
    ✓ renders SummaryCards with totalClicks and uniqueVisitors
    ✓ renders ClicksChart
    ✓ renders ReferrersChart
    ✓ renders DevicePieChart
    ✓ renders CountryTable

  Delete:
    ✓ shows delete button
    ✓ shows confirmation dialog before deleting
    ✓ calls useDeleteLink on confirmation
    ✓ shows success message after deletion

  Security:
    ✓ token input is type="password"
    ✓ token does not appear in page URL (window.location.href check)
```
