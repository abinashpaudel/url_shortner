# Assumptions & Decisions

This file documents every assumption, design decision, and open question made during the
planning and implementation of the URL Shortener project. Each entry records the decision,
the rationale, and any alternatives considered.

---

## Storage

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| S1 | Use **AWS DynamoDB** as the sole data store | Serverless-native, no connection pooling needed for Lambda, scales to zero cost, single-digit ms reads | PostgreSQL (RDS) — ops overhead, cold connections; Redis — volatile, needs backup strategy |
| S2 | Store URLs in a **single-table design** with composite keys | DynamoDB best practice; avoids table proliferation; enables efficient access patterns with GSIs | Multi-table — simpler mental model but more expensive and harder to manage at scale |
| S3 | Use **DynamoDB TTL** for link expiration | Zero-cost, serverless expiry without a scheduler job | EventBridge + Lambda cleanup job — adds complexity and cost |
| S4 | Analytics events stored in a **separate DynamoDB table** (`url-analytics`) | Keeps the URL-resolution lookup small and fast; analytics writes are isolated from link data; allows independent scaling | Same table as URLs — complicates access patterns; separate service (Kinesis) — overengineered for prototype |

---

## URL Shortening Logic

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| U1 | Default short code is **6-character alphanumeric** (`[a-zA-Z0-9]`) generated randomly | ~56 billion combinations; collision probability negligible at prototype scale | NanoID — good but adds dependency; sequential IDs — enumerable, insecure |
| U2 | Users may supply a **custom alias** (3–50 chars, `[a-zA-Z0-9_-]`) | Improves usability and memorability | Auto-only — simpler but less flexible |
| U3 | Custom aliases are **case-sensitive** | Avoids ambiguity (`MyLink` ≠ `mylink`); consistent with common shorteners | Case-insensitive — simpler UX but requires normalization and extra collision surface |
| U4 | Links have an **optional expiry** (ISO 8601 datetime) | Enables time-limited campaigns; enforced at redirect time and via DynamoDB TTL | No expiry — simpler but not suitable for real use cases |
| U5 | Expired or non-existent short codes return **404** with a JSON error body | Clear, standard HTTP semantics | Redirect to homepage — masks errors, hides bugs |

---

## Analytics

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| A1 | Track per-click: **timestamp, IP, user-agent, referrer, country (from IP), device type** | Covers standard analytics requirements; derivable from request headers without user identity | Full geo-IP database — too heavy for Lambda; third-party analytics (Segment) — out of scope |
| A2 | Analytics writes are **awaited in parallel, capped at 1000 ms, with all errors caught** on the redirect path. *(Revised in TASK-014; originally fire-and-forget.)* | Lambda freezes the execution environment as soon as the handler returns, so un-awaited writes are suspended and lost if the environment is not reused. Awaiting costs one parallel DynamoDB round trip (~5–10 ms). The cap and error handling keep the original goal: tracking can never fail a redirect. The cap started at 200 ms and was raised to 1000 ms after deployment showed first writes in a new Lambda environment take ~300 ms; a 200 ms cap lost those clicks. Warm redirects are unaffected (writes ~5 ms). | Fire-and-forget: loses events unpredictably on Lambda. Queue (SQS/Kinesis): still a network call per click, more infrastructure. |
| A3 | Analytics **aggregation** (total clicks, unique IPs, top referrers, clicks by day) computed **at query time** using DynamoDB Query + scan reduction | Keeps writes simple; acceptable for prototype data volumes | Pre-aggregated counters — faster reads but complex write path; ElasticSearch — overengineered |
| A4 | Analytics available via **REST API endpoint** (`GET /api/links/{code}/analytics`) | Directly consumable by a React dashboard | GraphQL — flexible but adds complexity |
| A5 | **IP address is hashed (SHA-256)** before storage | Privacy best practice; still allows unique-visitor counting without storing raw PII | Store raw IP — simpler but a privacy/compliance risk |

---

## Authentication & Authorization

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| AU1 | **No user sign-up required** to shorten URLs | Reduces friction; matches the assignment requirement | Cognito user pools — adds value but out of scope |
| AU2 | Link **creator receives a secret management token** (UUID) at creation time | Allows the creator to view analytics and delete their link without an account | No ownership — anyone can delete any link (insecure); full auth — out of scope |
| AU3 | Management token passed as **`X-Management-Token` header** | Standard, non-URL-exposed credential passing | Query param — leaked in logs and browser history |
| AU4 | API Gateway **API key** required for all `/api/*` write endpoints | Prevents abuse without full auth; cheap to implement on APIGW | No key — open to spam; Cognito — full auth system, out of scope for anonymous use |

---

## Reliability & Rate Limiting

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| R1 | Rate limit: **20 URL creations per IP per hour** | Reasonable for legitimate use; deters abuse without blocking real users | 10/hour — too restrictive; unlimited — open to spam |
| R2 | Rate limit: **200 redirects per IP per minute** | Prevents crawler abuse; well above human browsing pace | No redirect limit — DDoS vector |
| R3 | Rate limiting enforced via **API Gateway usage plans + AWS WAF** | Serverless-native, no state to manage in Lambda | In-Lambda rate limiting with DynamoDB counter — adds latency and cost per request |
| R4 | Short code **collision on creation retried up to 3 times** then returns 409 | Deterministic failure behavior with clear client signal | Infinite retry — could loop; fail immediately — false negatives |

---

## Redirect Behavior

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| RD1 | Use **HTTP 302 (Found)** for all redirects | 301 is cached permanently by browsers; cached redirects never hit the server, breaking click analytics. 302 ensures every click is counted. | 301 — better for SEO and performance but incompatible with analytics |
| RD2 | Redirect response includes **`Cache-Control: no-store`** | Belt-and-suspenders: prevents any intermediate proxy or CDN from caching the redirect | Default caching — risks analytics misses at CDN layer |

---

## Deployment & Infrastructure

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| D1 | **AWS Lambda + API Gateway + DynamoDB** | Serverless, scales to zero, minimal ops, matches assignment target | ECS/Fargate — more control but more ops; EC2 — no serverless benefit |
| D2 | Infrastructure defined with **AWS CDK (TypeScript)** | Type-safe, consistent with the TypeScript codebase; first-class AWS support | Terraform — excellent but cross-language context switch; SAM — less flexible |
| D3 | **Single Lambda function** with Express + `aws-serverless-express` adapter (or Hono) | Easier local development; single deployment unit for prototype | One Lambda per route — cleaner separation but heavy for a prototype |
| D4 | **HTTPS only** enforced at API Gateway level | Transport security baseline; API GW terminates TLS | Self-managed cert — unnecessary complexity |
| D5 | **Environment variables** (not hardcoded) for all config: table names, region, etc. | Security and portability; Lambda environment variables are encrypted at rest by KMS | Config in code — fails security review immediately |
| D6 | Frontend: **React (Vite + TypeScript)** served from **S3 + CloudFront** | Serverless frontend delivery; pairs naturally with the API backend | Next.js — SSR adds complexity; plain HTML — not production-grade |

---

## Security

| # | Decision | Rationale | Alternatives Considered |
|---|----------|-----------|------------------------|
| SEC1 | All user-supplied URLs **validated against an allowlist of schemes** (`http`, `https` only) | Prevents `javascript:`, `data:`, `file:` injection attacks | Reject non-http — same thing, different framing |
| SEC2 | Custom aliases **sanitized with strict regex** before use as DynamoDB keys | Prevents injection via path traversal or special characters | Encoding only — masks issues rather than rejecting them |
| SEC3 | **DynamoDB access via IAM role** (Lambda execution role), not static credentials | Least privilege; no long-lived secrets to rotate or leak | Access key/secret in env vars — high risk, fails security review |
| SEC4 | **AWS WAF** attached to API Gateway | Blocks common attack patterns (SQLi, XSS probes, bad bots) at the edge | No WAF — exposes Lambda to raw internet traffic |
| SEC5 | **CORS policy** restricted to known frontend origin in production | Prevents unauthorized cross-origin API calls | Wildcard `*` CORS — acceptable in dev only |

---

## Decisions Recorded During Implementation

| # | Decision | Rationale | Decided by |
|---|----------|-----------|------------|
| DI1 | **Keep unsalted SHA-256 for IP hashing** (no HMAC key) | Engineer's call after review. Known limitation: IPv4 hashes can be reversed by brute force; recorded as a residual risk in THREAT_MODEL.md (TM-008). | Engineer (after Group C review) |
| DI2 | **Leave API Gateway's default `execute-api` URL enabled** for now | Engineer's call. Known limitation: callers using that URL bypass CloudFront; API Gateway throttling still applies. | Engineer (after Group C review) |
| DI3 | **Skip AWS WAF (TASK-023) for now** | Engineer's call: avoids ~$9/month in fixed fees for the prototype. Consequences: no per-IP rate limits (R1, R2 are not enforced), no AWS managed rule groups at the edge. Remaining controls: API Gateway throttling (500 burst / 100 per second, account-wide for this API), application input validation, API key on write endpoints. Can be added later without code changes (WafStack + `webAclId` on the distribution). | Engineer (before TASK-024) |
| DI4 | **Skip the automated integration tests (TASK-029 to TASK-034) for now** | Engineer's call. DynamoDB Local needs Docker or Java, neither installed. Coverage in their place: 681 backend unit tests, a 61-test end-to-end security suite that runs the real HTTP stack with an in-memory database, `scripts/smoke-test.sh` (15 checks) run against the deployed API Gateway and CloudFront URLs, and engineer manual testing of the UI. Gap: no automated test runs the code against a real DynamoDB table, so key-schema or TTL-type mistakes would only be caught by the smoke test. | Engineer (after TASK-024) |

---

## Open Questions / Future Work

| # | Item | Impact |
|---|------|--------|
| OQ1 | Should there be a **link preview** (unfurl) before redirect? | Medium — improves trust but adds latency |
| OQ2 | Should **QR codes** be generated per short link? | Low — nice-to-have, easy to add post-MVP |
| OQ3 | Should the **analytics dashboard** support date range filtering? | Medium — deferred to brownfield scenario |
| OQ4 | Should **bulk URL creation** be supported via CSV upload? | Low — out of scope for prototype |
| OQ5 | **Custom domain support** (e.g. `short.yourdomain.com`)? | High value but requires Route 53 + ACM work beyond prototype scope |
