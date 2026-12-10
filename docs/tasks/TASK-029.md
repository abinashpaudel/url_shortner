# TASK-029: Integration Test — Create and Resolve a Short Link

**Type**: Integration Test  
**Scenario**: Greenfield  
**Depends On**: TASK-007, TASK-008  
**Estimated Effort**: 2 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify the core end-to-end flow of the URL shortener: a URL is submitted, a short code is generated and stored in a real DynamoDB table, and a redirect resolves it correctly. This test uses a real DynamoDB instance (local via `dynamodb-local` Docker container) — no mocks.

**Why integration test (not unit)?**
Unit tests mock DynamoDB. This test proves that:
- The DynamoDB schema (key names, attribute types) matches what the code writes and reads
- TTL attribute is set correctly as a numeric Unix epoch
- Conditional put (collision guard) works against real DynamoDB
- PutItem → GetItem round-trip is consistent

**Test environment setup:**
- Start `amazon/dynamodb-local` Docker container on port 8000 before tests
- Create both tables (`url-links`, `url-analytics`) via AWS SDK using `CreateTable`
- Set environment variables: `LINKS_TABLE=url-links-test`, `ANALYTICS_TABLE=url-analytics-test`, `AWS_REGION=us-east-1`, `AWS_ACCESS_KEY_ID=local`, `AWS_SECRET_ACCESS_KEY=local`, `DYNAMODB_ENDPOINT=http://localhost:8000`
- Tear down tables after tests (or use Jest `--forceExit`)

**Test runner**: Jest  
**File**: `backend/src/__tests__/integration/createAndResolve.integration.test.ts`

---

## Test Plan

```
Setup (beforeAll):
  - Start DynamoDB local (or assert it is running)
  - Create url-links-test table with correct schema
  - Create url-analytics-test table with correct schema

Teardown (afterAll):
  - Delete both test tables

Describe: Integration — Create and Resolve Short Link

  TC-001: Create link with auto-generated code
    Given: a valid URL "https://www.example.com/long-path"
    When:  POST /api/links with { url }
    Then:
      ✓ response status is 201
      ✓ response body contains code (6 alphanumeric chars)
      ✓ response body contains shortUrl
      ✓ response body contains managementToken (UUID v4 format)
      ✓ response body contains createdAt (ISO 8601)
      ✓ DynamoDB item exists for the returned code
      ✓ DynamoDB item.originalUrl equals submitted URL
      ✓ DynamoDB item.managementTokenHash is a 64-char hex string
      ✓ DynamoDB item.managementTokenHash !== managementToken (token is hashed)
      ✓ DynamoDB item.clickCount is 0

  TC-002: Resolve a created link (redirect)
    Given: a link created in TC-001
    When:  GET /{code}
    Then:
      ✓ response status is 302
      ✓ Location header equals the original URL exactly
      ✓ Cache-Control header is "no-store"

  TC-003: Create link with custom alias
    Given: a valid URL and customAlias "my-integration-test"
    When:  POST /api/links with { url, customAlias }
    Then:
      ✓ response status is 201
      ✓ response body code equals "my-integration-test"
      ✓ DynamoDB item.isCustomAlias is true
      ✓ DynamoDB item.code equals "my-integration-test"

  TC-004: Duplicate custom alias rejected
    Given: alias "my-integration-test" already exists (TC-003)
    When:  POST /api/links with same customAlias
    Then:
      ✓ response status is 409
      ✓ response body error is "ALIAS_TAKEN"

  TC-005: Resolve unknown code returns 404
    When:  GET /xxxxxx (non-existent code)
    Then:
      ✓ response status is 404
      ✓ response body error is "NOT_FOUND"

  TC-006: Create link with expiry
    Given: a valid URL and expiresAt 1 hour from now
    When:  POST /api/links with { url, expiresAt }
    Then:
      ✓ response status is 201
      ✓ DynamoDB item.expiresAt is a number (Unix epoch)
      ✓ DynamoDB item.expiresAt equals Math.floor(new Date(expiresAt).getTime() / 1000)

  TC-007: Redirect increments clickCount
    Given: a link with clickCount = 0
    When:  GET /{code} (redirect)
    Then:
      ✓ DynamoDB item.clickCount is 1 after redirect
      ✓ After 3 redirects, clickCount is 3
```

---

## Setup Notes

```bash
# Run DynamoDB local before tests
docker run -d -p 8000:8000 amazon/dynamodb-local

# Run integration tests
npm run test:integration
```

Add to `package.json`:
```json
"test:integration": "jest --testPathPattern=integration --forceExit"
```
