# TASK-033: Integration Test — URL Validation and Security Rules

**Type**: Integration Test  
**Scenario**: Ambiguous (Security)  
**Depends On**: TASK-016  
**Estimated Effort**: 1.5 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify that all URL validation and security rules are enforced at the HTTP handler level — not just in unit tests of the validation service in isolation. This confirms that the validation is wired into the handler correctly and that no malicious URL can be stored in DynamoDB.

**Why integration test (not unit)?**
- Unit tests test `ValidationService` in isolation with mocked dependencies
- This test fires real HTTP requests through the full handler stack and verifies:
  1. The handler correctly calls validation before any DynamoDB write
  2. No DynamoDB write occurs on validation failure (confirmed by checking table is empty)
  3. The HTTP status codes and error response bodies match the API contract

**Test environment**: DynamoDB local  
**File**: `backend/src/__tests__/integration/validation.integration.test.ts`

---

## Test Plan

```
Setup (beforeAll):
  - Create url-links-test table (empty)

Setup (beforeEach):
  - Confirm url-links-test table is empty (scan count = 0)

Teardown (afterAll):
  - Delete test table

Describe: Integration — URL Validation Security

  Scheme injection (TM-002):

  TC-032: javascript: URL is rejected and not stored
    When:  POST /api/links { url: "javascript:alert(document.cookie)" }
    Then:
      ✓ response status is 400
      ✓ response body error is "INVALID_URL"
      ✓ url-links-test table remains empty (no DynamoDB write)

  TC-033: data: URL is rejected and not stored
    When:  POST /api/links { url: "data:text/html,<script>alert(1)</script>" }
    Then:
      ✓ response status is 400
      ✓ url-links-test table remains empty

  TC-034: file: URL is rejected and not stored
    When:  POST /api/links { url: "file:///etc/passwd" }
    Then:
      ✓ response status is 400
      ✓ url-links-test table remains empty

  SSRF / Private IP (TM-005, TM-006):

  TC-035: AWS IMDS URL is rejected
    When:  POST /api/links { url: "http://169.254.169.254/latest/meta-data/" }
    Then:
      ✓ response status is 400
      ✓ response body error is "INVALID_URL"
      ✓ url-links-test table remains empty

  TC-036: Private IP URL (RFC1918) is rejected
    When:  POST /api/links { url: "http://192.168.1.1/admin" }
    Then:
      ✓ response status is 400
      ✓ url-links-test table remains empty

  TC-037: Localhost URL is rejected
    When:  POST /api/links { url: "http://localhost:3000" }
    Then:
      ✓ response status is 400
      ✓ url-links-test table remains empty

  Alias injection (TM-007):

  TC-038: Path traversal alias is rejected
    When:  POST /api/links { url: "https://example.com", customAlias: "../api/admin" }
    Then:
      ✓ response status is 400
      ✓ response body error is "INVALID_ALIAS"
      ✓ url-links-test table remains empty

  TC-039: Reserved alias "api" is rejected
    When:  POST /api/links { url: "https://example.com", customAlias: "api" }
    Then:
      ✓ response status is 400
      ✓ response body error is "ALIAS_RESERVED"
      ✓ url-links-test table remains empty

  TC-040: Reserved alias "admin" is rejected
    When:  POST /api/links { url: "https://example.com", customAlias: "admin" }
    Then:
      ✓ response status is 400
      ✓ url-links-test table remains empty

  Valid URLs are accepted:

  TC-041: Valid https URL is accepted and stored
    When:  POST /api/links { url: "https://www.github.com/user/repo" }
    Then:
      ✓ response status is 201
      ✓ url-links-test table has 1 item

  TC-042: Valid http URL is accepted and stored
    When:  POST /api/links { url: "http://example.com/path?q=1" }
    Then:
      ✓ response status is 201
      ✓ url-links-test table has 1 item

  Error response security:

  TC-043: 400 error response does not leak internal paths or stack traces
    When:  POST /api/links { url: "javascript:alert(1)" }
    Then:
      ✓ response body does not contain "node_modules"
      ✓ response body does not contain ".ts:" (TypeScript file reference)
      ✓ response body does not contain "at " (stack trace line prefix)
      ✓ response body has exactly { error, message, requestId } keys
```
