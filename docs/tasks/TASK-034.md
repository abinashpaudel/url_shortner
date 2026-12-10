# TASK-034: Integration Test — Rate Limiting Behaviour

**Type**: Integration Test  
**Scenario**: Infrastructure  
**Depends On**: TASK-022, TASK-023  
**Estimated Effort**: 1.5 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify that rate limiting is enforced correctly at the AWS WAF and API Gateway layer. This test must run against a deployed AWS environment (not DynamoDB local) since WAF and API Gateway throttling cannot be replicated locally.

**Why integration test (not unit)?**
Rate limiting is enforced at the infrastructure layer (WAF + API Gateway), not in application code. There is nothing to unit test. This test verifies the infrastructure configuration is correct after deployment.

**Test environment**: Deployed AWS stack (staging environment)  
**Runner**: Jest with longer timeout (30s per test)  
**File**: `backend/src/__tests__/integration/rateLimiting.integration.test.ts`

> ⚠️ **Note**: This test suite is tagged `@aws` and skipped in CI unless `RUN_AWS_TESTS=true` is set. It requires a deployed stack and valid API key in environment variables.

---

## Test Plan

```
Setup:
  - Read INTEGRATION_BASE_URL from env
  - Read INTEGRATION_API_KEY from env
  - Assert both are set, else skip all tests

Describe: Integration — Rate Limiting (AWS deployed stack)

  TC-044: Single valid request succeeds
    When:  POST /api/links with valid URL and API key
    Then:
      ✓ response status is 201

  TC-045: Burst of requests within limit succeeds
    Given: Send 10 requests in quick succession
    When:  POST /api/links × 10 (sequential, rapid)
    Then:
      ✓ all 10 responses are 201 (within burst limit)

  TC-046: Request without API key returns 403
    When:  POST /api/links with no x-api-key header
    Then:
      ✓ response status is 403 (API Gateway rejects before Lambda)

  TC-047: Request with invalid API key returns 403
    When:  POST /api/links with x-api-key: "invalid-key"
    Then:
      ✓ response status is 403

  TC-048: Redirect path does not require API key
    Given: a valid short code
    When:  GET /{code} with no x-api-key header
    Then:
      ✓ response status is 302 (no auth required for redirects)

  TC-049: Health endpoint does not require API key
    When:  GET /health with no x-api-key header
    Then:
      ✓ response status is 200

  TC-050: HTTPS enforced — HTTP redirects to HTTPS (CloudFront)
    When:  HTTP GET to CloudFront domain
    Then:
      ✓ response status is 301 or 302
      ✓ Location header starts with "https://"

  TC-051: CORS rejects unknown origins
    When:  POST /api/links with Origin: "https://evil.example.com"
    Then:
      ✓ response does NOT include Access-Control-Allow-Origin header
         (or header does not equal the evil origin)

  TC-052: CORS accepts known origin
    When:  POST /api/links with Origin: {ALLOWED_ORIGIN from env}
    Then:
      ✓ response includes Access-Control-Allow-Origin: {ALLOWED_ORIGIN}
```

---

## Environment Variables Required

```bash
INTEGRATION_BASE_URL=https://your-cloudfront-domain
INTEGRATION_API_KEY=your-api-key-value
ALLOWED_ORIGIN=https://your-cloudfront-domain
RUN_AWS_TESTS=true
```

## Running

```bash
RUN_AWS_TESTS=true npm run test:integration -- --testPathPattern=rateLimiting
```
