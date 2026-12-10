# TASK-020: CDK — DynamoDB Stack

**Scenario**: Infrastructure  
**Depends On**: —  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Create the AWS CDK stack that provisions both DynamoDB tables. This is the foundation of the infrastructure — the Lambda and API Gateway stacks depend on the table ARNs produced here.

**File**: `infra/lib/DynamoDbStack.ts`

**Tables to provision:**

### Table 1: `url-links`
- Partition key: `code` (String)
- No sort key
- Billing: PAY_PER_REQUEST (on-demand)
- Encryption: AWS managed key (SSE)
- Point-in-time recovery: enabled
- TTL attribute: `expiresAt`
- Removal policy: RETAIN (never accidentally deleted by CDK destroy)

### Table 2: `url-analytics`
- Partition key: `pk` (String)
- Sort key: `sk` (String)
- Billing: PAY_PER_REQUEST
- Encryption: AWS managed key
- Point-in-time recovery: enabled
- No TTL (analytics retained indefinitely)
- Removal policy: RETAIN
- GSI: `code-timestamp-index`
  - PK: `pk`
  - SK: `timestamp`
  - Projection: ALL

**Outputs** (exported for use by LambdaStack):
- `linksTableName`
- `linksTableArn`
- `analyticsTableName`
- `analyticsTableArn`
- `analyticsGsiArn`

---

## Acceptance Criteria

- [ ] Both tables provisioned with correct key schemas
- [ ] `url-links` has TTL enabled on `expiresAt`
- [ ] `url-analytics` has GSI `code-timestamp-index`
- [ ] Both tables have PAY_PER_REQUEST billing (no provisioned capacity)
- [ ] Both tables have SSE enabled
- [ ] Both tables have PITR enabled
- [ ] Both tables have `RemovalPolicy.RETAIN`
- [ ] Table names and ARNs exported as CfnOutput
- [ ] `cdk synth` produces valid CloudFormation with no errors
- [ ] No hardcoded ARNs or account IDs

---

## Unit Tests to Write

CDK infrastructure is tested with **CDK assertions** (not Jest unit tests in the traditional sense).

**File**: `infra/test/DynamoDbStack.test.ts`

```
Describe: DynamoDbStack

  url-links table:
    ✓ creates a DynamoDB table with PK "code" (STRING)
    ✓ billing mode is PAY_PER_REQUEST
    ✓ SSE is enabled
    ✓ PITR is enabled
    ✓ TTL attribute is "expiresAt"
    ✓ DeletionPolicy is Retain

  url-analytics table:
    ✓ creates a DynamoDB table with PK "pk" (STRING) and SK "sk" (STRING)
    ✓ billing mode is PAY_PER_REQUEST
    ✓ SSE is enabled
    ✓ PITR is enabled
    ✓ has GSI named "code-timestamp-index"
    ✓ GSI PK is "pk", SK is "timestamp"
    ✓ GSI projection type is ALL
    ✓ DeletionPolicy is Retain

  Outputs:
    ✓ stack has CfnOutput for linksTableName
    ✓ stack has CfnOutput for analyticsTableName
```
