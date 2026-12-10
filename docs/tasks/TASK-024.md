# TASK-024: CDK — Frontend Stack (S3 + CloudFront)

**Scenario**: Infrastructure  
**Depends On**: TASK-022  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Create the CDK stack that provisions the S3 bucket for the React SPA and the CloudFront distribution that serves it, with proper cache policies, security headers, and routing to API Gateway for backend paths.

**File**: `infra/lib/FrontendStack.ts`

**Components:**

### S3 Bucket (SPA assets)
- Block all public access — accessed ONLY via CloudFront OAC
- S3-managed encryption
- Versioning: enabled (for safe deployments)
- Removal policy: RETAIN

### CloudFront Distribution
- **Origin 1 (default)**: S3 bucket via OAC
  - Cache policy: `CACHING_OPTIMIZED` (1 year for versioned assets)
- **Origin 2**: API Gateway endpoint
  - Cache policy: `CACHING_DISABLED` (no cache on API responses)

**Behaviours (path-based routing):**
| Path Pattern | Origin | Cache |
|-------------|--------|-------|
| `/api/*` | API Gateway | Disabled |
| `/health` | API Gateway | Disabled |
| `/{code}` (3–50 alphanumeric chars) | API Gateway | Disabled |
| `/*` (default) | S3 | Optimized |

**Security headers (CloudFront Response Headers Policy):**
```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
```

**SPA routing support:**
- Error responses: 404 → `/index.html` with 200 status (React Router handles client-side routing)

**WAF:**
- Attach Web ACL from WafStack via `webAclId` prop

**Outputs:**
- `distributionDomainName` — the CloudFront URL
- `distributionId` — for cache invalidations on deploy

---

## Acceptance Criteria

- [ ] S3 bucket has all public access blocked
- [ ] CloudFront uses OAC (not OAI — OAC is the current AWS recommendation)
- [ ] `/api/*` paths route to API Gateway, not S3
- [ ] `/{code}` paths route to API Gateway, not S3
- [ ] Default `/*` path routes to S3
- [ ] `index.html` has `Cache-Control: no-cache` (not 1-year cache)
- [ ] 404 errors redirect to `index.html` with 200 status (SPA routing)
- [ ] All security headers present in CloudFront response headers policy
- [ ] `X-Frame-Options: DENY` prevents clickjacking
- [ ] HTTPS enforced (HTTP redirected to HTTPS)
- [ ] WAF Web ACL attached
- [ ] Distribution domain name exported as CfnOutput
- [ ] `cdk synth` produces valid CloudFormation

---

## Unit Tests to Write

**File**: `infra/test/FrontendStack.test.ts`

```
Describe: FrontendStack

  S3:
    ✓ S3 bucket has BlockPublicAcls: true
    ✓ S3 bucket has BlockPublicPolicy: true
    ✓ S3 bucket has IgnorePublicAcls: true
    ✓ S3 bucket has RestrictPublicBuckets: true

  CloudFront:
    ✓ distribution has ViewerProtocolPolicy REDIRECT_TO_HTTPS on default behaviour
    ✓ distribution has a behaviour for /api/* path pattern
    ✓ distribution has a behaviour for /health path pattern
    ✓ /api/* behaviour has caching disabled
    ✓ default behaviour cache policy is CACHING_OPTIMIZED
    ✓ custom error response maps 404 to index.html with 200 status

  Security headers:
    ✓ response headers policy includes Strict-Transport-Security
    ✓ response headers policy includes X-Content-Type-Options: nosniff
    ✓ response headers policy includes X-Frame-Options: DENY

  Outputs:
    ✓ stack has CfnOutput for distributionDomainName
    ✓ stack has CfnOutput for distributionId
```
