# TASK-010: Implement GET /health Handler

**Scenario**: Greenfield  
**Depends On**: TASK-001  
**Estimated Effort**: 30 minutes  
**Status**: ⬜ Not Started

---

## Description

Implement a lightweight health check endpoint. This endpoint is used by API Gateway, CloudFront, and monitoring tools to verify the Lambda function is running and responding correctly. It performs no DynamoDB calls — it must respond even if the database is unavailable.

**Files**:
- `backend/src/handlers/health.ts` — handler function
- `backend/src/routes/health.ts` — Hono route registration

**Response shape:**
```json
{
  "status": "ok",
  "timestamp": "2024-12-10T10:00:00.000Z"
}
```

---

## Acceptance Criteria

- [ ] `GET /health` returns `200`
- [ ] Response body contains `{ "status": "ok", "timestamp": "<ISO 8601>" }`
- [ ] `timestamp` is the current time at the moment of the request (not build time)
- [ ] Response time is <5ms (no I/O operations)
- [ ] No DynamoDB calls made
- [ ] No `any` types

---

## Unit Tests to Write

**File**: `backend/src/__tests__/handlers/health.test.ts`

```
Describe: GET /health

  ✓ returns 200
  ✓ response body has status: "ok"
  ✓ response body has timestamp field
  ✓ timestamp is a valid ISO 8601 string
  ✓ timestamp reflects current time (within 1 second of Date.now())
  ✓ Content-Type is application/json
```
