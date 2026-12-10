# TASK-032: Integration Test — Management Token Auth (Delete and Analytics)

**Type**: Integration Test  
**Scenario**: Ambiguous (Security)  
**Depends On**: TASK-009, TASK-015, TASK-017  
**Estimated Effort**: 2 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify the management token security model end-to-end against a real DynamoDB instance. This proves that:
- The raw token returned at creation can authenticate the owner for delete and analytics
- Wrong tokens are rejected
- The stored value is a hash (not the raw token)
- Token verification uses constant-time comparison

**Why integration test (not unit)?**
- Must verify the full round-trip: token generated at create → hash stored in DDB → hash retrieved → comparison succeeds
- Unit tests mock DynamoDB, so they cannot prove the hash is stored correctly and retrieved correctly
- Must prove that a DynamoDB table scan would reveal only hashes, not raw tokens

**Test environment**: DynamoDB local  
**File**: `backend/src/__tests__/integration/tokenAuth.integration.test.ts`

---

## Test Plan

```
Setup (beforeAll):
  - Create url-links-test and url-analytics-test tables

Teardown (afterAll):
  - Delete both tables

Describe: Integration — Management Token Authentication

  TC-024: Token returned at creation authenticates for analytics
    Given: POST /api/links → receives { code, managementToken }
    When:  GET /api/links/{code}/analytics
           Header: x-management-token: {managementToken}
    Then:
      ✓ response status is 200
      ✓ response body is valid AggregatedAnalytics shape

  TC-025: Token returned at creation authenticates for delete
    Given: POST /api/links → receives { code, managementToken }
    When:  DELETE /api/links/{code}
           Header: x-management-token: {managementToken}
    Then:
      ✓ response status is 204
      ✓ DynamoDB item for code is deleted (GetItem returns null)

  TC-026: Wrong token rejected on analytics endpoint
    Given: a valid code with known managementToken
    When:  GET /api/links/{code}/analytics
           Header: x-management-token: "wrong-token-value"
    Then:
      ✓ response status is 401
      ✓ response body error is "UNAUTHORIZED"

  TC-027: Wrong token rejected on delete endpoint
    Given: a valid code with known managementToken
    When:  DELETE /api/links/{code}
           Header: x-management-token: "wrong-token-value"
    Then:
      ✓ response status is 401
      ✓ DynamoDB item still exists (not deleted)

  TC-028: Missing token header rejected
    Given: a valid code
    When:  GET /api/links/{code}/analytics (no x-management-token header)
    Then:
      ✓ response status is 401

  TC-029: Raw token not stored in DynamoDB
    Given: POST /api/links → receives { code, managementToken }
    When:  Direct DynamoDB GetItem on url-links-test for code
    Then:
      ✓ item has field "managementTokenHash"
      ✓ item does NOT have field "managementToken"
      ✓ item.managementTokenHash !== managementToken (hash ≠ raw)
      ✓ item.managementTokenHash is 64 hex characters

  TC-030: Deleted link returns 404 on subsequent requests
    Given: a link that was successfully deleted (TC-025)
    When:  GET /{code}
    Then:
      ✓ response status is 404
    When:  GET /api/links/{code}/analytics with correct token
    Then:
      ✓ response status is 404

  TC-031: One link's token cannot authenticate another link
    Given: Link A with tokenA, Link B with tokenB
    When:  GET /api/links/{codeB}/analytics
           Header: x-management-token: {tokenA}
    Then:
      ✓ response status is 401
    When:  DELETE /api/links/{codeA}
           Header: x-management-token: {tokenB}
    Then:
      ✓ response status is 401
      ✓ both links still exist in DynamoDB
```
