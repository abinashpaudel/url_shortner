# TASK-011: Add Request Middleware (requestId, logger, errorHandler)

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Implement three Hono middleware functions that apply to all routes. These are cross-cutting concerns that must be in place before any handler runs.

**Files**:
- `backend/src/middleware/requestId.ts`
- `backend/src/middleware/logger.ts`
- `backend/src/middleware/errorHandler.ts`

---

### Middleware 1: requestId

Generates or propagates a unique request ID for every incoming request.

**Behaviour:**
- If `X-Request-ID` header is present in the incoming request, use that value
- Otherwise generate a new UUID v4
- Store in Hono context: `c.set('requestId', id)`
- Add to every response header: `X-Request-ID: {id}`

---

### Middleware 2: logger

Structured JSON request/response logging to stdout (captured by CloudWatch).

**Logs on request start:**
```json
{
  "level": "info",
  "event": "request",
  "requestId": "...",
  "method": "GET",
  "path": "/abc123",
  "userAgent": "...",
  "ip": "..."
}
```

**Logs on response:**
```json
{
  "level": "info",
  "event": "response",
  "requestId": "...",
  "status": 302,
  "durationMs": 12
}
```

**Security rule**: The logger must NEVER log request body content (could contain URLs with tokens) or response body content (could contain management tokens).

---

### Middleware 3: errorHandler

Global catch-all error handler that maps unhandled errors to safe JSON responses.

**Behaviour:**
- Catches any error that propagates through Hono's error handling
- If `AppError`: map to appropriate HTTP status (uses same mapping as handlers)
- If unknown error: log at `error` level with stack trace (to CloudWatch only), return `500` with opaque message
- Response body always follows the envelope: `{ error, message, requestId }`
- Stack traces and internal error details are NEVER sent to the client

**AppError class** (define in `backend/src/types/errors.ts`):
```typescript
class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly message: string,
    public readonly httpStatus: number
  ) { super(message) }
}
```

---

## Acceptance Criteria

- [ ] Every response includes `X-Request-ID` header
- [ ] `X-Request-ID` is propagated from request if present, otherwise a new UUID
- [ ] Every request produces two structured JSON log lines (request + response)
- [ ] Log lines are valid JSON parseable strings
- [ ] Logger does not log request body or response body
- [ ] `AppError` thrown in any handler produces correct HTTP status and error envelope
- [ ] Unknown errors produce `500` with no stack trace in response body
- [ ] Unknown errors are logged to stdout with full stack trace
- [ ] `requestId` is included in all error response bodies
- [ ] All middleware applied globally (not per-route)
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/middleware/requestId.test.ts`
```
  ✓ adds X-Request-ID header to response when not in request
  ✓ propagates X-Request-ID from request if present
  ✓ generated ID matches UUID v4 format
  ✓ sets requestId in Hono context
```

**File**: `backend/src/__tests__/middleware/logger.test.ts`
```
  ✓ logs a request event on each incoming request
  ✓ logs a response event after handler completes
  ✓ log output is valid JSON
  ✓ log includes requestId, method, path, status
  ✓ log does NOT include request body
  ✓ log does NOT include response body
```

**File**: `backend/src/__tests__/middleware/errorHandler.test.ts`
```
  ✓ AppError with INVALID_URL → 400 response with { error, message, requestId }
  ✓ AppError with UNAUTHORIZED → 401 response
  ✓ AppError with NOT_FOUND → 404 response
  ✓ Unknown Error → 500 response
  ✓ 500 response body does not contain stack trace
  ✓ 500 response body does not contain original error message
  ✓ 500 error is logged to stdout with full stack trace
  ✓ All error responses are valid JSON
  ✓ All error responses include requestId
```
