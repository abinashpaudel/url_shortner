# TASK-026: Implement Typed API Client

**Scenario**: Frontend  
**Depends On**: TASK-025  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement the frontend API client — a typed abstraction over `fetch` that all React components and hooks use to communicate with the backend. No component should call `fetch` directly.

**Files:**
- `frontend/src/api/client.ts` — base fetch wrapper
- `frontend/src/api/links.ts` — link creation and deletion functions
- `frontend/src/api/analytics.ts` — analytics fetch function
- `frontend/src/hooks/useCreateLink.ts` — TanStack Query mutation
- `frontend/src/hooks/useAnalytics.ts` — TanStack Query query
- `frontend/src/hooks/useDeleteLink.ts` — TanStack Query mutation

**client.ts responsibilities:**
- Reads `VITE_API_BASE_URL` and `VITE_API_KEY` from `import.meta.env`
- Attaches `x-api-key` header to every request
- Accepts optional `managementToken` and attaches `x-management-token` header
- Parses JSON response
- On non-2xx response: parses error body and throws typed `ApiError`

```typescript
class ApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly message: string,
    public readonly status: number
  ) { super(message) }
}
```

**API functions (fully typed against SPECIFICATION.md):**

```typescript
// links.ts
createLink(input: CreateLinkRequest): Promise<CreateLinkResponse>
deleteLink(code: string, managementToken: string): Promise<void>

// analytics.ts
getAnalytics(code: string, managementToken: string): Promise<AnalyticsResponse>
```

**TanStack Query hooks:**
- `useCreateLink()` → `useMutation` wrapping `createLink`
- `useDeleteLink()` → `useMutation` wrapping `deleteLink`
- `useAnalytics(code, token)` → `useQuery` wrapping `getAnalytics`, disabled until both `code` and `token` are provided

---

## Acceptance Criteria

- [ ] All types in `src/types/` match API contract in `SPECIFICATION.md` exactly
- [ ] `ApiError` class exported and used consistently
- [ ] `x-api-key` header attached to all requests automatically
- [ ] `x-management-token` header attached only when `managementToken` is provided
- [ ] `createLink` returns typed `CreateLinkResponse`
- [ ] `getAnalytics` returns typed `AnalyticsResponse`
- [ ] `deleteLink` returns `void` on success
- [ ] All three TanStack Query hooks exported from `src/hooks/`
- [ ] `useAnalytics` does not fire when code or token are empty strings
- [ ] No `any` types
- [ ] No direct `fetch` calls outside of `client.ts`

---

## Unit Tests to Write

**File**: `frontend/src/__tests__/api/client.test.ts`

Use `vitest` (Vite's native test runner) with `msw` (Mock Service Worker) to intercept fetch calls.

```
Describe: apiFetch (base client)

  ✓ attaches x-api-key header on every request
  ✓ attaches Content-Type: application/json
  ✓ does not attach x-management-token when not provided
  ✓ attaches x-management-token when provided
  ✓ returns parsed JSON on 2xx response
  ✓ throws ApiError on 4xx response
  ✓ throws ApiError on 5xx response
  ✓ ApiError contains code, message, status from response body
  ✓ uses VITE_API_BASE_URL as base URL prefix

Describe: createLink
  ✓ calls POST /api/links
  ✓ sends url, customAlias, expiresAt in request body
  ✓ returns CreateLinkResponse on success
  ✓ throws ApiError on error response

Describe: getAnalytics
  ✓ calls GET /api/links/{code}/analytics
  ✓ attaches management token header
  ✓ returns AnalyticsResponse on success

Describe: deleteLink
  ✓ calls DELETE /api/links/{code}
  ✓ attaches management token header
  ✓ resolves void on 204 success
```
