# TASK-030: Integration Test — Link Expiry Enforcement

**Type**: Integration Test  
**Scenario**: Greenfield  
**Depends On**: TASK-007, TASK-008  
**Estimated Effort**: 1.5 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI4)

---

## Description

Verify that link expiry is correctly enforced at the redirect layer. This test cannot be a unit test because it requires verifying the interaction between the expiry timestamp stored in DynamoDB and the runtime check in the redirect handler — including the edge case where DynamoDB TTL has not yet fired but the link is logically expired.

**Why integration test (not unit)?**
- Unit tests mock DynamoDB, so they cannot verify that the `expiresAt` field is written as a numeric Unix epoch (the TTL-compatible format)
- Must prove that a link written with a past `expiresAt` is correctly rejected by the redirect handler even when the DynamoDB TTL daemon has not yet deleted it
- Must prove that a link with a future `expiresAt` redirects successfully

**Test environment**: DynamoDB local (same setup as TASK-029)  
**File**: `backend/src/__tests__/integration/expiry.integration.test.ts`

---

## Test Plan

```
Setup (beforeAll):
  - Assert DynamoDB local is running
  - Create url-links-test table

Teardown (afterAll):
  - Delete test table

Describe: Integration — Link Expiry

  TC-008: Creating a link with past expiresAt is rejected
    Given: expiresAt = "2020-01-01T00:00:00Z" (past)
    When:  POST /api/links with { url, expiresAt }
    Then:
      ✓ response status is 422
      ✓ response body error is "EXPIRY_IN_PAST"
      ✓ no DynamoDB item written

  TC-009: Creating a link with future expiresAt succeeds
    Given: expiresAt = now + 24 hours
    When:  POST /api/links with { url, expiresAt }
    Then:
      ✓ response status is 201
      ✓ DynamoDB item exists
      ✓ DynamoDB item.expiresAt is a Number (not a string)
      ✓ DynamoDB item.expiresAt value equals Math.floor(Date.parse(expiresAt) / 1000)

  TC-010: Redirect succeeds for non-expired link
    Given: a link with expiresAt = now + 24 hours
    When:  GET /{code}
    Then:
      ✓ response status is 302
      ✓ Location header is correct

  TC-011: Redirect returns 410 for expired link (Lambda-level check)
    Given: a DynamoDB item written directly with expiresAt = now - 1 second
           (simulating TTL lag — item still exists in DDB but is logically expired)
    When:  GET /{code}
    Then:
      ✓ response status is 410
      ✓ response body error is "EXPIRED"
      ✓ No analytics event written (expired links should not record clicks)

  TC-012: Link with no expiresAt never expires
    Given: a link created with no expiresAt field
    When:  GET /{code}
    Then:
      ✓ response status is 302 (not 410)
      ✓ DynamoDB item has no expiresAt attribute

  TC-013: expiresAt boundary — link expiring in 1 second
    Given: a link with expiresAt = now + 1 second
    When:  GET /{code} immediately
    Then:
      ✓ response status is 302 (not yet expired)
    When:  GET /{code} after 2 seconds (sleep)
    Then:
      ✓ response status is 410 (now expired)
```

---

## Setup Notes

TC-011 requires writing a DynamoDB item directly (bypassing the API) with a past `expiresAt` to simulate the TTL lag scenario. Use the AWS SDK `PutItem` directly in the test setup.

```typescript
// Direct DynamoDB write for TC-011
await docClient.send(new PutCommand({
  TableName: 'url-links-test',
  Item: {
    code: 'expired-test',
    originalUrl: 'https://example.com',
    createdAt: new Date().toISOString(),
    expiresAt: Math.floor(Date.now() / 1000) - 1,  // 1 second ago
    managementTokenHash: hashToken(generateToken()),
    clickCount: 0,
    creatorIpHash: hashIp('1.2.3.4'),
    isCustomAlias: false,
  }
}))
```
