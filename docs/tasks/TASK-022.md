# TASK-022: CDK — API Gateway Stack

**Scenario**: Infrastructure  
**Depends On**: TASK-021  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Create the CDK stack that provisions the HTTP API Gateway with all routes, CORS configuration, throttling, and Lambda integration.

**File**: `infra/lib/ApiGatewayStack.ts`

**API Gateway type**: HTTP API (not REST API — lower cost, lower latency, adequate for this use case)

**Routes:**
| Method | Path | Auth |
|--------|------|------|
| POST | /api/links | API key |
| GET | /api/links/{code}/analytics | API key |
| DELETE | /api/links/{code} | API key |
| GET | /{code} | None |
| GET | /health | None |

**CORS configuration:**
- `allowOrigins`: `[props.allowedOrigin]` (CloudFront domain — not `*`)
- `allowMethods`: GET, POST, DELETE, OPTIONS
- `allowHeaders`: `content-type`, `x-api-key`, `x-management-token`
- `maxAge`: 300 seconds

**Throttling (default stage):**
- Burst limit: 500 req/s
- Rate limit: 100 req/s

**API key:**
- Create API key for write-endpoint protection
- Create usage plan linked to the API key
- Apply usage plan to `/api/links POST`, `/api/links/{code}/analytics GET`, `/api/links/{code} DELETE`

**Note:** HTTP API does not natively support API keys. Options:
1. Use a Lambda authorizer to check the `x-api-key` header
2. Use REST API instead (simpler API key support but higher latency/cost)

**Decision**: Use a simple Lambda authorizer for the write endpoints that checks `x-api-key` against an environment variable. This keeps HTTP API's performance benefits while adding API key protection.

**Outputs:**
- `apiEndpoint` — the APIGW invoke URL
- `apiId`

---

## Acceptance Criteria

- [ ] HTTP API (not REST API) provisioned
- [ ] All 5 routes registered with correct methods and paths
- [ ] Lambda integration connected to all routes
- [ ] CORS configured with specific origin (not `*`)
- [ ] Default stage throttle configured (500 burst, 100 rate)
- [ ] API key / authorizer attached to write endpoints
- [ ] API endpoint exported as CfnOutput
- [ ] `cdk synth` produces valid CloudFormation

---

## Unit Tests to Write

**File**: `infra/test/ApiGatewayStack.test.ts`

```
Describe: ApiGatewayStack

  API config:
    ✓ creates an HTTP API (not REST API)
    ✓ default stage is auto-deployed

  Routes:
    ✓ POST /api/links route exists
    ✓ GET /api/links/{code}/analytics route exists
    ✓ DELETE /api/links/{code} route exists
    ✓ GET /{code} route exists
    ✓ GET /health route exists

  CORS:
    ✓ CORS allowOrigins does not contain "*"
    ✓ CORS allows GET, POST, DELETE, OPTIONS methods
    ✓ CORS allows x-api-key and x-management-token headers

  Throttling:
    ✓ default route throttle burst limit is 500
    ✓ default route throttle rate limit is 100

  Outputs:
    ✓ stack has CfnOutput for apiEndpoint
```
