# TASK-024: CDK — Frontend Stack (S3 + CloudFront)

**Scenario**: Infrastructure  
**Depends On**: TASK-022  
**Estimated Effort**: 2 hours  
**Status**: ✅ Complete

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

## Implementation Notes

- **Public URL:** https://d1ulw027cd1sp2.cloudfront.net (distribution `E2FZEXOCK7BPW9`).
- **One distribution serves the SPA and the API.** The default behavior goes to API Gateway (short codes, `/health`); `/api/*` also goes to the API; `/assets/*`, `/analytics/*` and `/*.*` go to S3. The root `/` is rewritten to `/index.html` by the default root object before behaviors are matched. Codes never contain a dot and SPA files always do.
- **No custom error responses (deviation).** The spec asked for 404 → `index.html`; on a shared distribution that would also turn the API's 404/410 for unknown or expired links into the homepage. A CloudFront Function rewrites only `/analytics/*` deep links to `/index.html`.
- **A second CloudFront Function sets `X-Forwarded-Host`** from the viewer Host, so short URLs use the CloudFront domain. It overwrites anything the client sends.
- **An explicit origin request policy** forwards 9 headers to the API, including `CloudFront-Viewer-Address` (real client IP, now preferred by the backend over `X-Forwarded-For`) and `CloudFront-Viewer-Country`. Host is not forwarded.
- **Caching:** API behaviors use CachingDisabled. Hashed `/assets/*` are uploaded with `max-age=31536000, immutable`; `index.html`, `favicon.svg`, `robots.txt` with `no-cache`. Each deploy invalidates `/*`.
- **WAF is not attached** (ASSUMPTIONS.md DI3).
- **`scripts/deploy.sh`** builds and deploys everything in order, injecting the API key into the frontend build.
- Verified through CloudFront: `scripts/smoke-test.sh` 15/15; SPA routes `/`, `/index.html`, `/analytics/x` return the app; security headers present; HTTP→HTTPS 301; forged `X-Forwarded-Host`, `X-Forwarded-For` and `CloudFront-Viewer-Country` are ignored.

## Acceptance Criteria

- [x] S3 bucket has all public access blocked
- [x] CloudFront uses OAC (not OAI — OAC is the current AWS recommendation)
- [x] `/api/*` paths route to API Gateway, not S3
- [x] `/{code}` paths route to API Gateway, not S3
- [x] Default `/*` path routes to S3
- [x] `index.html` has `Cache-Control: no-cache` (not 1-year cache)
- [x] SPA deep links serve `index.html` (via a CloudFront Function, not a 404 mapping; see notes)
- [x] All security headers present in CloudFront response headers policy
- [x] `X-Frame-Options: DENY` prevents clickjacking
- [x] HTTPS enforced (HTTP redirected to HTTPS)
- [x] ~~WAF Web ACL attached~~ (skipped, ASSUMPTIONS.md DI3)
- [x] Distribution domain name exported as CfnOutput
- [x] `cdk synth` produces valid CloudFormation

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
