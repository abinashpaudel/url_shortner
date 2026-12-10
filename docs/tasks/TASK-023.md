# TASK-023: CDK — WAF Stack

**Scenario**: Infrastructure  
**Depends On**: TASK-022  
**Estimated Effort**: 1.5 hours  
**Status**: ⏭️ Skipped (engineer decision, see ASSUMPTIONS.md DI3)

---

## Description

Create the CDK stack that provisions AWS WAF (Web ACL) and attaches it to the CloudFront distribution (or API Gateway as fallback). WAF is the first line of defence against malicious traffic.

**File**: `infra/lib/WafStack.ts`

**Important**: WAF Web ACLs for CloudFront must be created in `us-east-1` regardless of the main stack region. This stack must be deployed to `us-east-1`.

**WAF Rules (in priority order):**

1. **AWS Managed Rules — Common Rule Set** (priority 1)
   - Protects against OWASP Top 10: SQLi, XSS, path traversal, known bad inputs
   - Action: Block

2. **AWS Managed Rules — Known Bad Inputs** (priority 2)
   - Blocks log4j, Spring4Shell, and other known CVEs
   - Action: Block

3. **IP Rate Rule — Link Creation** (priority 3)
   - Rate limit: 20 requests per 5-minute window per IP
   - Scope: `POST /api/links` path only
   - Action: Block with 429 response

4. **IP Rate Rule — Redirects** (priority 4)
   - Rate limit: 2000 requests per 5-minute window per IP (≈ 200/min... but WAF min window is 5 min, so 200*5=1000 — conservative: 2000 per 5 min)
   - Scope: `GET /` paths (redirects)
   - Action: Block

**Outputs:**
- `webAclArn` — used by FrontendStack to attach to CloudFront

---

## Acceptance Criteria

- [ ] Web ACL created in `us-east-1`
- [ ] AWS Managed Common Rule Set included
- [ ] AWS Managed Known Bad Inputs Rule Set included
- [ ] IP-based rate rule for link creation included
- [ ] IP-based rate rule for redirects included
- [ ] All rules have explicit priorities (no conflicts)
- [ ] Web ACL ARN exported as CfnOutput
- [ ] `cdk synth` produces valid CloudFormation

---

## Unit Tests to Write

**File**: `infra/test/WafStack.test.ts`

```
Describe: WafStack

  Web ACL:
    ✓ creates a WAF WebACL with CLOUDFRONT scope
    ✓ default action is ALLOW (rules block specific patterns, not everything)

  Managed rules:
    ✓ includes AWSManagedRulesCommonRuleSet
    ✓ includes AWSManagedRulesKnownBadInputsRuleSet
    ✓ managed rules have NONE override action (use rule's own action)

  Rate rules:
    ✓ includes a rate-based rule for link creation path
    ✓ link creation rate limit is 20 or less (per 5-minute window)
    ✓ includes a rate-based rule for redirect paths
    ✓ redirect rate limit is configured

  Outputs:
    ✓ stack has CfnOutput for webAclArn
```
