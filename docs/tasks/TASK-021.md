# TASK-021: CDK — Lambda Stack

**Scenario**: Infrastructure  
**Depends On**: TASK-020  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Create the CDK stack that provisions the Lambda function with its IAM execution role, environment variables, and least-privilege DynamoDB permissions.

**File**: `infra/lib/LambdaStack.ts`

**Lambda configuration:**
- Runtime: Node.js 20.x
- Architecture: arm64 (Graviton2 — 20% cheaper, faster cold starts)
- Memory: 256 MB
- Timeout: 10 seconds
- Handler: `index.handler`
- Code: `lambda.Code.fromAsset('../backend/dist')` (bundled by esbuild)
- Environment variables:
  - `LINKS_TABLE` — from DynamoDbStack output
  - `ANALYTICS_TABLE` — from DynamoDbStack output
  - `ALLOWED_ORIGIN` — from stack props
  - `NODE_ENV` — `production`

**IAM role (least privilege):**

The Lambda execution role must only have the specific actions it needs on specific table ARNs. No wildcard actions. No wildcard resources.

```
url-links table:
  dynamodb:GetItem
  dynamodb:PutItem
  dynamodb:UpdateItem
  dynamodb:DeleteItem

url-analytics table:
  dynamodb:PutItem
  dynamodb:Query

url-analytics GSI:
  dynamodb:Query
```

Also requires the standard Lambda execution role (CloudWatch Logs write access) — provided by `lambda.Role` defaults.

**Outputs:**
- `lambdaFunctionArn`
- `lambdaFunctionName`

---

## Acceptance Criteria

- [ ] Lambda function created with Node.js 20.x and arm64 architecture
- [ ] Memory set to 256 MB, timeout 10 seconds
- [ ] All four environment variables set
- [ ] IAM policy has NO wildcard actions (no `dynamodb:*`)
- [ ] IAM policy has NO wildcard resources (no `arn:aws:dynamodb:*`)
- [ ] `dynamodb:Scan` is NOT in the policy (explicitly excluded)
- [ ] `dynamodb:DescribeTable` is NOT in the policy
- [ ] Lambda can write to CloudWatch Logs (standard execution role)
- [ ] `cdk synth` produces valid CloudFormation with no errors
- [ ] Lambda ARN exported as CfnOutput

---

## Unit Tests to Write

**File**: `infra/test/LambdaStack.test.ts`

```
Describe: LambdaStack

  Function config:
    ✓ runtime is NODEJS_20_X
    ✓ architecture is ARM_64
    ✓ memory size is 256
    ✓ timeout is 10 seconds
    ✓ handler is "index.handler"

  Environment variables:
    ✓ LINKS_TABLE env var is set
    ✓ ANALYTICS_TABLE env var is set
    ✓ ALLOWED_ORIGIN env var is set
    ✓ NODE_ENV env var is "production"

  IAM policy:
    ✓ policy does NOT contain dynamodb:Scan
    ✓ policy does NOT contain dynamodb:DescribeTable
    ✓ policy does NOT use wildcard resource "*"
    ✓ policy grants GetItem on url-links table ARN
    ✓ policy grants PutItem on url-links table ARN
    ✓ policy grants UpdateItem on url-links table ARN
    ✓ policy grants DeleteItem on url-links table ARN
    ✓ policy grants PutItem on url-analytics table ARN
    ✓ policy grants Query on url-analytics table ARN

  Outputs:
    ✓ stack has CfnOutput for lambdaFunctionArn
```
