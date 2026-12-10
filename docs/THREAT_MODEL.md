# URL Shortener — Threat Model

**Version**: 1.0  
**Status**: Final  
**Methodology**: STRIDE  
**Last Updated**: 2024-12  
**Companion Docs**: `DESIGN.md`, `ASSUMPTIONS.md`

---

## Table of Contents

1. [Scope & Methodology](#1-scope--methodology)
2. [System Assets](#2-system-assets)
3. [Trust Boundaries](#3-trust-boundaries)
4. [Data Flow Diagram (Security View)](#4-data-flow-diagram-security-view)
5. [STRIDE Threat Analysis](#5-stride-threat-analysis)
6. [Threat Register](#6-threat-register)
7. [Attack Scenarios (Detailed)](#7-attack-scenarios-detailed)
8. [Security Controls Summary](#8-security-controls-summary)
9. [Residual Risks](#9-residual-risks)
10. [Security Testing Checklist](#10-security-testing-checklist)

---

## 1. Scope & Methodology

### 1.1 Scope

This threat model covers all components of the URL Shortener system:

- React SPA (frontend)
- AWS API Gateway (HTTP API)
- AWS Lambda (backend logic)
- AWS DynamoDB (url-links, url-analytics tables)
- AWS CloudFront + WAF (edge)
- AWS S3 (static asset hosting)
- Data in transit and at rest
- Deployment and CI/CD pipeline (infrastructure)

**Out of scope:** AWS account-level security (IAM user management, billing anomalies, root account protection) — these are infrastructure baseline controls, not application-layer concerns.

### 1.2 Methodology: STRIDE

Each threat is categorised by the STRIDE model:

| Letter | Category | Question |
|--------|----------|---------|
| **S** | Spoofing | Can an attacker impersonate a legitimate user or component? |
| **T** | Tampering | Can an attacker modify data in transit or at rest? |
| **R** | Repudiation | Can an attacker deny they performed an action? |
| **I** | Information Disclosure | Can an attacker read data they should not? |
| **D** | Denial of Service | Can an attacker degrade availability? |
| **E** | Elevation of Privilege | Can an attacker gain more access than intended? |

### 1.3 Risk Rating

Each threat is rated on:
- **Likelihood**: Low / Medium / High
- **Impact**: Low / Medium / High / Critical
- **Risk**: Likelihood × Impact
- **Status**: Mitigated / Partially Mitigated / Accepted / Open

---

## 2. System Assets

Assets ordered by sensitivity:

| Asset | Sensitivity | Why |
|-------|-------------|-----|
| DynamoDB `url-links` table | **High** | Contains all short codes, original URLs, management token hashes, creator IP hashes |
| DynamoDB `url-analytics` table | **Medium** | Contains hashed IPs, user agents, click patterns — linkable to individuals with effort |
| Management token (at creation) | **High** | Allows deletion and analytics access of a link. Shown once to user. |
| AWS Lambda execution role | **Critical** | Has DynamoDB read/write access. Compromise = full data access |
| API Gateway API key | **Medium** | Prevents spam link creation. Not a user-identity credential. |
| CloudFront distribution | **Medium** | Outage = full service unavailability |
| S3 bucket (SPA assets) | **Low** | Public read (via CloudFront OAC). No secrets. |
| Original URLs | **Low–Medium** | Could reveal user intent/behaviour if exposed en masse |

---

## 3. Trust Boundaries

```
┌─────────────────────────────────────────────────────────────────────┐
│  TRUST ZONE: Internet (UNTRUSTED)                                    │
│                                                                      │
│  - Anonymous end users                                               │
│  - Automated bots and crawlers                                       │
│  - Malicious actors                                                  │
│                                                                      │
│  ════════════════ BOUNDARY 1: CloudFront + WAF ══════════════════   │
│                                                                      │
│  TRUST ZONE: AWS Edge (PARTIALLY TRUSTED)                            │
│  - CloudFront PoPs                                                   │
│  - WAF evaluation                                                    │
│  - TLS termination                                                   │
│                                                                      │
│  ════════════════ BOUNDARY 2: API Gateway ══════════════════════    │
│                                                                      │
│  TRUST ZONE: AWS Application Layer (TRUSTED)                         │
│  - API Gateway (validates API key)                                   │
│  - Lambda function                                                   │
│                                                                      │
│  ════════════════ BOUNDARY 3: IAM Role ══════════════════════════   │
│                                                                      │
│  TRUST ZONE: AWS Data Layer (HIGHLY TRUSTED)                         │
│  - DynamoDB tables                                                   │
│  - Encrypted at rest (SSE)                                           │
└─────────────────────────────────────────────────────────────────────┘
```

**Key principle**: Each boundary adds a gate. An attacker must bypass every boundary to reach data. Compromising one boundary does not automatically compromise the next.

---

## 4. Data Flow Diagram (Security View)

```
                      [1] HTTPS
[Browser] ──────────────────────────► [CloudFront]
              TLS 1.2+                     │
              No plaintext HTTP            │ [2] Forward request
                                           ▼
                                       [AWS WAF]
                                           │
                                   Rate check, rule eval
                                           │ [3] Pass or BLOCK
                                           ▼
                                    [API Gateway]
                                           │
                                   API key check (writes)
                                           │ [4] Invoke
                                           ▼
                                      [Lambda]
                                           │
                              ┌────────────┴────────────┐
                              │                         │
                      [5] GetItem/PutItem       [6] PutItem/Query
                              │                         │
                              ▼                         ▼
                        [DynamoDB               [DynamoDB
                         url-links]              url-analytics]
                        
Sensitive data at each numbered point:
[1] Management token (in header), URL being shortened — ENCRYPTED (TLS)
[2] Same — still encrypted
[3] CloudFront adds Viewer-Country — still encrypted between CF and APIGW
[4] Lambda receives: URL, alias, token, User-Agent, IP — in memory only
[5] Stored: code, originalUrl, tokenHash, creatorIpHash — ENCRYPTED at rest
[6] Stored: ipHash, userAgent, referrer, country — ENCRYPTED at rest
```

**What is NEVER stored:**
- Raw IP addresses
- Raw management tokens
- Cookies
- Browser fingerprints
- User identities of any kind

---

## 5. STRIDE Threat Analysis

### 5.1 Spoofing

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| S1 | Attacker submits a request pretending to be the link creator to delete/view analytics | Management token validation | Low | High | **Medium** |
| S2 | Attacker forges `x-api-key` header to bypass write rate limiting | API key check | Low | Medium | **Low** |
| S3 | Attacker spoofs `X-Forwarded-For` header to bypass IP rate limiting | WAF rate rule | Medium | Medium | **Medium** |
| S4 | Attacker spoofs `CloudFront-Viewer-Country` header to inject false country analytics | Country field in analytics | High | Low | **Low** |

### 5.2 Tampering

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| T1 | Attacker intercepts redirect and modifies the `Location` header | TLS in transit | Very Low | Critical | **Low** (TLS mitigates) |
| T2 | Attacker with DynamoDB access modifies `originalUrl` to point to malicious site | DynamoDB url-links | Very Low | Critical | **Low** (IAM mitigates) |
| T3 | Attacker modifies S3 SPA assets to inject malicious JavaScript | S3 bucket | Very Low | High | **Low** (OAC + bucket policy) |
| T4 | Attacker submits a URL that itself redirects to a malicious destination | URL content | High | Medium | **Medium** |

### 5.3 Repudiation

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| R1 | Attacker creates malicious short links and denies it | Creator attribution | High | Medium | **Medium** |
| R2 | Attacker deletes their link to destroy evidence of abuse | Audit trail | Medium | Medium | **Medium** |
| R3 | Lambda function errors go unlogged, making incidents hard to investigate | CloudWatch logs | Low | Medium | **Low** |

### 5.4 Information Disclosure

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| I1 | Attacker enumerates all short codes to discover private/sensitive links | DynamoDB scan | Medium | High | **High** |
| I2 | Attacker reads DynamoDB table to obtain management tokens | Token storage | Very Low | High | **Low** (hashed) |
| I3 | Stack traces or error details leaked in API responses | Error handler | Low | Medium | **Low** |
| I4 | Attacker reads analytics to infer traffic patterns of a URL they don't own | Analytics endpoint auth | Low | Medium | **Low** (token-gated) |
| I5 | CloudFront access logs expose URL patterns and IP addresses | Log storage | Low | Low | **Low** |
| I6 | Management token exposed in browser URL bar if passed as query param | Frontend implementation | Low | High | **Low** (header-only) |

### 5.5 Denial of Service

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| D1 | Attacker floods `POST /api/links` to exhaust Lambda concurrency | Link creation | Medium | High | **High** |
| D2 | Attacker floods `GET /{code}` to exhaust Lambda concurrency | Redirect path | High | High | **High** |
| D3 | Attacker creates millions of links filling DynamoDB with garbage | DynamoDB storage | Medium | Medium | **Medium** |
| D4 | Attacker fills `url-analytics` with fake click data | Analytics accuracy | Medium | Medium | **Medium** |
| D5 | Targeted attack exhausts Lambda concurrency for other AWS workloads | AWS account | Low | High | **Medium** |

### 5.6 Elevation of Privilege

| ID | Threat | Target | Likelihood | Impact | Risk |
|----|--------|--------|-----------|--------|------|
| E1 | Attacker exploits Lambda vulnerability to execute arbitrary code and pivot to DynamoDB | Lambda runtime | Very Low | Critical | **Medium** |
| E2 | Attacker uses path traversal in custom alias to access admin routes | Alias validation | Low | High | **Low** |
| E3 | Attacker injects NoSQL-like payloads into DynamoDB key inputs | Input sanitisation | Low | High | **Low** |
| E4 | Attacker uses `javascript:` or `data:` URL to execute code in the browser of a redirect victim | URL validation | Medium | High | **High** |

---

## 6. Threat Register

Full register with mitigations, ordered by risk:

### CRITICAL / HIGH Risk Threats

---

**TM-001** — Code Enumeration (I1)  
*An attacker systematically tries all 6-character alphanumeric codes to discover "private" short URLs.*

- **Likelihood**: Medium — trivial to automate
- **Impact**: High — exposes URLs intended to be shared only with specific recipients
- **Risk**: HIGH
- **Mitigations**:
  1. Random code generation (not sequential) — 56B combinations
  2. WAF rate rule: 200 redirects/IP/min cap — slows enumeration dramatically
  3. No `/api/links` list endpoint — codes cannot be listed, only accessed directly
- **Residual Risk**: An attacker with many IPs (botnet) could still enumerate over weeks. Mitigation: this is a known limitation of URL shorteners with no auth. Documented in ASSUMPTIONS.md (AU1).
- **Status**: Partially Mitigated

---

**TM-002** — Open Redirect Exploitation (E4)  
*An attacker shortens a `javascript:alert(document.cookie)` or `data:text/html,...` URL. A victim who clicks the short link executes attacker code in their browser.*

- **Likelihood**: Medium — common attack against URL shorteners
- **Impact**: High — full XSS on click, cookie theft, phishing
- **Risk**: HIGH
- **Mitigations**:
  1. `ValidationService` rejects any URL whose scheme is not exactly `http` or `https`
  2. URLs parsed with the `URL` constructor — invalid URLs rejected before scheme check
  3. *(Added in TASK-016)* URLs with embedded credentials are rejected: in `https://google.com@evil.com` the browser goes to `evil.com`, a common phishing trick
  4. *(Added in TASK-016)* Links back to the shortener itself are rejected, so a short link cannot hide its destination behind another short link or form a redirect loop
  5. *(Added in TASK-016)* URLs containing control characters (CR, LF, tab, NUL) are rejected, and the stored URL is the parser's normalised, printable-ASCII form, so a stored link cannot inject response headers
  3. Test cases in security test suite cover: `javascript:`, `data:`, `vbscript:`, `file://`
- **Residual Risk**: A valid HTTPS URL that itself contains malicious content (e.g. a phishing page) cannot be blocked without a URL scanning service. Noted in ASSUMPTIONS.md (OQ — malware scanning deferred).
- **Status**: Mitigated (for scheme injection); Partially Mitigated (for content-level phishing)

---

**TM-003** — Link Creation Flood / DDoS (D1, D2)  
*An attacker floods the service with requests, exhausting Lambda concurrency and making the service unavailable for legitimate users.*

- **Likelihood**: High — trivially easy, no cost to attacker
- **Impact**: High — full service outage
- **Risk**: HIGH
- **Mitigations**:
  1. WAF IP rate rule: 20 creations/IP/hour (link creation)
  2. WAF IP rate rule: 200 redirects/IP/minute (redirect path)
  3. API Gateway throttle: 500 req/s burst limit (account-wide protection)
  4. Lambda concurrency limit: 1,000 (default) prevents runaway spend
- **Residual Risk**: Distributed attack from many IPs can still consume capacity. Mitigation: AWS Shield Standard (included free) covers volumetric L3/L4 DDoS. L7 DDoS partially mitigated by WAF. Full protection requires AWS Shield Advanced (~$3,000/month — out of scope for prototype).
- **Status**: Partially Mitigated

---

**TM-004** — Management Token Brute Force (S1)  
*An attacker attempts to brute-force the management token for a known short code to gain delete/analytics access.*

- **Likelihood**: Low — UUID v4 has 2^122 entropy
- **Impact**: High — attacker can delete links or view analytics
- **Risk**: MEDIUM
- **Mitigations**:
  1. UUID v4 token: 2^122 ≈ 5.3 × 10^36 possible values — brute force is computationally infeasible
  2. Token comparison uses constant-time hash comparison (prevents timing attacks)
  3. No endpoint reveals whether a token is "close" — only valid or invalid
  4. WAF rate limiting reduces attempt frequency
- **Residual Risk**: None material. UUID v4 brute force is not feasible.
- **Status**: Mitigated

---

**TM-005** — Server-Side Request Forgery via URL Submission (E1 adjacent)  
*An attacker submits a URL pointing to an internal AWS metadata endpoint (`http://169.254.169.254/`) or a private service, causing Lambda to fetch it (if any preview/validation fetching is added later).*

- **Likelihood**: Low (current implementation does NOT fetch URLs) — but medium risk if a "preview" feature is added
- **Impact**: Critical — AWS instance metadata exposure, potential credential theft
- **Risk**: MEDIUM (current), CRITICAL (if URL fetching ever added)
- **Mitigations (current)**:
  1. Lambda never fetches the submitted URL — it only stores it
  2. Private IP range validation blocks `169.254.x.x`, `10.x.x.x`, `172.16-31.x.x`, `192.168.x.x`
- **Future mitigation required**: If URL preview/unfurl is ever added, it MUST use an isolated Lambda with no IAM permissions, and MUST block IMDS endpoint explicitly.
- **Status**: Mitigated (current scope)

---

**TM-006** — Private IP Shortening (SSRF-lite) (E4)  
*An attacker shortens `http://192.168.1.1/admin` or `http://10.0.0.1/secret`. The short link then becomes a tool to redirect corporate users to internal addresses.*

- **Likelihood**: Medium — common attack vector
- **Impact**: Medium — could redirect internal users to internal services
- **Risk**: MEDIUM
- **Mitigations**:
  1. ValidationService blocks all RFC1918 IP ranges
  2. Blocks `localhost`, `127.0.0.1`, `0.0.0.0`
  3. Blocks `169.254.169.254` (AWS IMDS), including its IPv6 address `fd00:ec2::254`
  4. *(Added in TASK-016)* Also blocks 100.64.0.0/10 (carrier-grade NAT), 198.18.0.0/15, multicast/reserved space (224.0.0.0 and above), and IPv6 unique-local, link-local and IPv4-mapped addresses
  5. Alternative IP spellings (`0x7f.0.0.1`, `0177.0.0.1`, `2130706433`, `127.1`) are caught because the URL parser normalises them to dotted decimal before the check
- **Residual Risk**: Only literal IPs and `localhost` are checked. A hostname whose DNS record points to a private address (for example `127.0.0.1.nip.io`) is accepted. Resolving DNS at creation time would not help, because the record can change afterwards (DNS rebinding). Impact is limited: the service never fetches the URL, so this cannot become SSRF against AWS. It only sends a visitor's own browser to an address on their network.
- **Status**: Mitigated

---

**TM-007** — Alias Injection / Path Traversal (E2, E3)  
*An attacker uses a custom alias like `../api/admin` or `%2F%2Fapi` to bypass routing or inject characters into DynamoDB keys.*

- **Likelihood**: Low
- **Impact**: High — routing bypass, data corruption
- **Risk**: MEDIUM
- **Mitigations**:
  1. Strict regex `^[a-zA-Z0-9_-]{3,50}$` — only alphanumeric, dash, underscore allowed
  2. URL-decoded before validation (handles percent-encoding attacks)
  3. DynamoDB uses parameterised expressions (AWS SDK) — not string-concatenated queries
- **Status**: Mitigated

---

**TM-008** — DynamoDB Table Breach (I2, T2)  
*An attacker gains read access to the DynamoDB tables (via misconfigured IAM, insider threat, or AWS vulnerability).*

- **Likelihood**: Very Low
- **Impact**: High
- **Risk**: MEDIUM
- **Mitigations**:
  1. Management tokens stored as SHA-256 hashes — raw tokens cannot be recovered
  2. IP addresses stored as SHA-256 hashes, never in raw form. **Limitation:** the hash is unsalted and the IPv4 space is only about 4.3 billion addresses, so an attacker who obtains the table can recover IPs by hashing every address, which takes minutes on a GPU. A keyed hash (HMAC-SHA-256 with a secret held outside the table) would prevent this. This is an open decision; see Residual Risks.
  3. No PII (names, emails, passwords) stored
  4. IAM policy: Lambda role has minimum necessary permissions, no `Scan` or `DescribeTable`
  5. SSE with AWS managed key — data encrypted at rest
  6. PITR enabled — allows rollback if data is tampered
- **What an attacker gains from table data**: Original URLs (linkable to click patterns), device types, countries, timestamps, and IP hashes that are recoverable by brute force (see item 2). No credentials. Management tokens cannot be recovered, because they are random 122-bit values, not drawn from a small space.
- **Status**: Mitigated

---

**TM-009** — IP Spoofing to Bypass Rate Limiting (S3)  
*An attacker forges the `X-Forwarded-For` header to make requests appear to come from different IPs, bypassing per-IP rate limits.*

- **Likelihood**: Medium — CloudFront passes `X-Forwarded-For` but it can be spoofed in some configurations
- **Impact**: Medium — rate limit bypass enables spam link creation
- **Risk**: MEDIUM
- **Mitigations**:
  1. WAF rate rules operate on the **CloudFront viewer IP** (the actual TCP connection IP), not the `X-Forwarded-For` header — CloudFront adds the real viewer IP as the last value in XFF
  2. API Gateway also records the real caller IP
- **Residual Risk**: An attacker using a botnet with many real IPs can still bypass per-IP limits. No application-level mitigation for this without full auth.
- **Status**: Mitigated (for header spoofing); Accepted (for botnet distributed attack)

---

**TM-010** — Analytics Data Poisoning (D4)  
*An attacker floods a short URL with fake redirect requests from many IPs to inflate or corrupt analytics data.*

- **Likelihood**: Medium
- **Impact**: Medium — misleading analytics to the link creator
- **Risk**: MEDIUM
- **Mitigations**:
  1. WAF rate limit per IP reduces single-source flooding
  2. IPs are hashed — unique visitor count is based on distinct `ipHash` values, so repeated same-IP requests don't inflate unique visitors
- **Residual Risk**: A distributed attack can still inflate total click counts. Bot-filtering via `deviceType = "bot"` (from User-Agent parsing) partially filters automated traffic. Full bot filtering would require CAPTCHA (out of scope).
- **Status**: Partially Mitigated

---

**TM-011** — Repudiation of Malicious Link Creation (R1, R2)  
*An attacker creates phishing or malware-distribution short links and later deletes them to remove evidence.*

- **Likelihood**: High (URL shorteners are commonly abused for phishing)
- **Impact**: Medium (legal/reputational risk to service operator)
- **Risk**: HIGH
- **Mitigations**:
  1. Creator IP hash stored at creation time — not PII, but useful for law enforcement with a hash preimage (the IP is known from logs)
  2. CloudWatch logs record all Lambda invocations with request IDs and IPs
  3. API Gateway access logs capture source IPs and timestamps
  4. DynamoDB PITR allows recovery of deleted items within 35 days
- **Residual Risk**: Logs must be retained and protected. If CloudWatch logs are not retained long enough, the audit trail is lost. Recommended: set CloudWatch log group retention to 90 days minimum.
- **Future enhancement**: Integrate with a URL reputation database (Google Safe Browsing API) to reject known-malicious URLs at creation time.
- **Status**: Partially Mitigated

---

## 7. Attack Scenarios (Detailed)

### Scenario 1: Phishing via URL Shortener

```
Attacker creates: POST /api/links { url: "https://evil-phishing-site.com/fake-login" }
Service creates short link: https://short.example.com/abc123
Attacker sends "abc123" to victims via email/SMS.
Victim clicks → 302 redirect → phishing site

Impact: Credential theft of victims.
Service's role: Unwitting intermediary.
```

**Current mitigation level**: None (content-based). The URL `https://evil-phishing-site.com` is a valid HTTPS URL.  
**Future mitigation**: Google Safe Browsing API check at creation time.  
**Accepted residual risk**: This is a known, accepted limitation of all URL shorteners. Documented in ASSUMPTIONS.md.

---

### Scenario 2: Short Code Enumeration Attack

```
Attacker writes script:
  for each code in [aaaaaa..zzzzzz]:
    GET https://short.example.com/{code}
    if 302: record(code, Location header)
    sleep(0.3s)  # stay under 200/min WAF rule

At 200 requests/min from one IP: 56B codes ÷ 200 req/min = 280M minutes = not feasible.
With 1,000 IPs (botnet): 280,000 minutes = ~194 days. Still not feasible.
```

**Conclusion**: WAF rate limiting makes enumeration computationally infeasible at scale. For a targeted attack on a known code (e.g. 7 chars remaining after partial knowledge), the search space is still too large.

---

### Scenario 3: Management Token Theft via XSS

```
Attacker finds XSS in a third-party site that embeds the URL shortener dashboard via iframe.
Attacker executes: document.getElementById('token-display').innerText

Impact: Management token stolen → attacker can delete link or view analytics.
```

**Current mitigation**:
1. `X-Frame-Options: DENY` prevents embedding in iframes.
2. Token is in React state only, not in DOM attributes or localStorage.
3. Content-Security-Policy prevents inline script execution.

**Residual risk**: A direct XSS on the URL shortener frontend itself (not a third-party) could read React state. React's escaping and CSP headers mitigate this significantly.

---

### Scenario 4: Malicious URL with Valid HTTPS Scheme

```
Attacker submits: { url: "https://legitimate-looking-domain.com/redirect?to=javascript:alert(1)" }

This passes URL validation (scheme is https, hostname is valid).
Victim redirects to: https://legitimate-looking-domain.com/redirect?to=javascript:alert(1)
If that site has an open redirect, the javascript: executes in victim's browser.
```

**Current mitigation**: None — this is a second-order attack through a third-party site's open redirect.  
**Conclusion**: URL shorteners cannot prevent this without full URL scanning. Accepted residual risk.

---

## 8. Security Controls Summary

### 8.1 Preventive Controls

| Control | Threat IDs Addressed | Layer |
|---------|---------------------|-------|
| HTTPS enforcement (CloudFront) | T1 | Edge |
| AWS WAF Managed Rules | D1, D2, E3 | Edge |
| WAF IP rate rule (creates) | D1, D3, S3 | Edge |
| WAF IP rate rule (redirects) | D2, D4 | Edge |
| API key on write endpoints | D1, D3 | APIGW |
| URL scheme validation | E4, TM-002 | Lambda |
| Private IP range blocking | TM-005, TM-006 | Lambda |
| Alias regex validation | E2, TM-007 | Lambda |
| Reserved word blocklist | E2 | Lambda |
| UUID v4 management token | S1, TM-004 | Lambda |
| Token stored as SHA-256 hash | I2, TM-008 | Lambda/DDB |
| IP stored as SHA-256 hash | I5, TM-008 | Lambda/DDB |
| IAM least-privilege role | E1, T2, TM-008 | AWS IAM |
| DynamoDB SSE | T2, TM-008 | DynamoDB |
| S3 OAC (no public access) | T3 | S3/CloudFront |
| Security response headers | E4, I3 | CloudFront |
| CORS restriction | S2, S4 | APIGW/Lambda |
| Parameterised DynamoDB SDK | E3, TM-007 | Lambda |

### 8.2 Detective Controls

| Control | Purpose | Location |
|---------|---------|---------|
| CloudWatch Lambda logs (structured JSON) | Error investigation, incident response | CloudWatch |
| API Gateway access logs | Source IP, path, response code per request | CloudWatch |
| CloudFront access logs | Full edge request log including viewer IP | S3 log bucket |
| WAF sampled requests | Evidence of blocked attacks | AWS Console / CloudWatch |
| DynamoDB PITR | Recovery from data tampering or accidental deletes | DynamoDB |
| `X-Request-ID` on every response | Correlates user-reported errors to log entries | Lambda middleware |
| `creatorIpHash` on each link | Attribution for abuse reports | DynamoDB url-links |

### 8.3 Corrective Controls

| Control | Scenario | Action |
|---------|---------|--------|
| DynamoDB PITR | Malicious bulk delete | Restore table to point before attack |
| CDK re-deploy | Misconfigured WAF rule | Roll back CDK stack version |
| Lambda environment variable update | Compromised API key | Rotate API key, update env var, redeploy |
| WAF rule update | New attack pattern | Add custom rule without code deployment |
| CloudFront invalidation | Compromised S3 assets | Invalidate distribution cache, re-deploy assets |

---

## 9. Residual Risks

The following risks are **accepted** after mitigations — meaning they remain but are considered tolerable for a prototype at this scale:

| Risk | Reason Accepted | Owner |
|------|----------------|-------|
| Phishing links cannot be detected | No URL scanning service integrated; documented as OQ | Engineer |
| Distributed enumeration from botnet | Requires auth or CAPTCHA to fully prevent; out of scope | Engineer |
| Analytics inflation from distributed bots | Bot filtering is best-effort (UA-based); full prevention requires CAPTCHA | Engineer |
| Management token lost = no recovery | By design for anonymous use; user warned at creation | Product Decision |
| DynamoDB TTL lag (up to 48h) | Lambda checks expiry at redirect time — belt-and-suspenders already in place | Engineer |
| **No WAF** (skipped, ASSUMPTIONS.md DI3): no per-IP rate limits and no managed edge rules, so TM-001, TM-003, TM-009 and TM-010 lose their WAF mitigations | Only API Gateway throttling (500 burst / 100 rps for the whole API) limits floods; one client can consume that budget. Add the WAF before real traffic. | Engineer |
| Lambda cold start latency spike | arm64 reduces it; provisioned concurrency available if needed | Engineer |
| Unsalted IP hashes can be reversed by brute force over the IPv4 space | Open decision: switch `hashIp` to HMAC-SHA-256 with a secret in SSM or Secrets Manager. Small code change plus one secret. | Engineer |
| Hostnames that resolve to private IPs via DNS are accepted (only literal IPs are blocked) | The service never fetches URLs, so there is no SSRF; impact is limited to a visitor's own browser. DNS checks at creation can be bypassed by rebinding. | Engineer |
| No malware scanning of destination URLs | Deferred to future enhancement; documented | Engineer |

---

## 10. Security Testing Checklist

### Unit Test Cases (implemented in `backend/src/__tests__/security/security.test.ts`)

Run with `npm run test:security`. The suite runs the real HTTP app with an in-memory DynamoDB stand-in, and every test name cites its threat ID. The list below is the original plan; the suite implements it plus the TASK-016 additions (credentials in URLs, self-links, header injection, extra IP ranges).


```
URL Validation:
  ✓ Rejects: javascript:alert(1)
  ✓ Rejects: data:text/html,<script>alert(1)</script>
  ✓ Rejects: vbscript:msgbox(1)
  ✓ Rejects: file:///etc/passwd
  ✓ Rejects: http://localhost
  ✓ Rejects: http://127.0.0.1
  ✓ Rejects: http://0.0.0.0
  ✓ Rejects: http://10.0.0.1
  ✓ Rejects: http://172.16.0.1
  ✓ Rejects: http://192.168.1.1
  ✓ Rejects: http://169.254.169.254 (AWS IMDS)
  ✓ Rejects: empty string
  ✓ Rejects: URL > 2048 chars
  ✓ Rejects: not a URL (plain text)
  ✓ Accepts: https://example.com
  ✓ Accepts: http://example.com/path?query=1#fragment

Alias Validation:
  ✓ Rejects: ../admin (path traversal)
  ✓ Rejects: <script> (XSS attempt)
  ✓ Rejects: api (reserved)
  ✓ Rejects: admin (reserved)
  ✓ Rejects: ab (too short, < 3 chars)
  ✓ Rejects: {51 chars} (too long)
  ✓ Accepts: my-link
  ✓ Accepts: MyLink123
  ✓ Accepts: my_link

Management Token:
  ✓ Returns 401 with missing token
  ✓ Returns 401 with wrong token
  ✓ Returns 401 with tampered token (extra chars)
  ✓ Accepts correct token
  ✓ Token comparison is constant-time (no timing oracle)

Error Responses:
  ✓ 500 errors do not include stack traces
  ✓ 500 errors do not include DynamoDB error details
  ✓ All errors include requestId
  ✓ No internal paths or file names in any error response
```

### Integration / E2E Test Cases

```
Rate Limiting:
  ✓ 21st creation request from same IP within 1 hour returns 429

Redirect Behaviour:
  ✓ 302 response includes Cache-Control: no-store
  ✓ Expired link returns 410, not 302
  ✓ Unknown code returns 404, not 302

Security Headers:
  ✓ Response includes X-Content-Type-Options: nosniff
  ✓ Response includes X-Frame-Options: DENY
  ✓ Response includes Strict-Transport-Security
  ✓ CORS header not present on requests from unknown origins
```

### Manual Penetration Testing Checklist

```
[ ] Test all URL validation bypasses (encoded URLs, unicode)
[ ] Test alias with SQL-like characters (' " ; --)
[ ] Confirm no DynamoDB error details in production 500 responses
[ ] Confirm management token not visible in CloudWatch logs
[ ] Confirm CloudFront does not cache 302 redirects
[ ] Confirm S3 bucket is not publicly accessible (direct URL returns 403)
[ ] Confirm API works over HTTPS; HTTP redirects to HTTPS
[ ] Verify WAF blocks request after rate limit
[ ] Test CORS: request from non-whitelisted origin returns no CORS headers
[ ] Verify DynamoDB table has no public access policy
```

---

*This threat model was produced using the STRIDE methodology. It is a living document and should be updated whenever new features are added or the deployment architecture changes. The engineer owns all risk acceptance decisions.*
