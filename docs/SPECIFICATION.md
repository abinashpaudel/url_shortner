# URL Shortener — Engineering Specification

**Version**: 1.0  
**Status**: Approved for Implementation  
**Last Updated**: 2024-12  

---

## Table of Contents

1. [Project Overview](#1-project-overview)
2. [System Architecture](#2-system-architecture)
3. [Data Model](#3-data-model)
4. [API Contract](#4-api-contract)
5. [Core Feature Specifications](#5-core-feature-specifications)
6. [Analytics Specification](#6-analytics-specification)
7. [Frontend Specification](#7-frontend-specification)
8. [Infrastructure Specification](#8-infrastructure-specification)
9. [Security Specification](#9-security-specification)
10. [Three Engineering Scenarios](#10-three-engineering-scenarios)
11. [Testing Strategy](#11-testing-strategy)
12. [Risks & Trade-offs](#12-risks--trade-offs)

---

## 1. Project Overview

### 1.1 Purpose

A URL shortener service that converts long URLs into short, shareable codes. It provides click analytics, optional custom aliases, link expiry, and an analytics dashboard. It is deployed serverlessly on AWS (Lambda + API Gateway + DynamoDB) with a React frontend served from S3/CloudFront.

### 1.2 Goals

- Accept a long URL and return a short URL.
- Redirect visitors from the short URL to the original with HTTP 302.
- Track analytics on every redirect (click count, timestamps, IP hash, referrer, user-agent, device, country).
- Provide an analytics dashboard (API + React UI).
- Support optional custom aliases and optional link expiry.
- Be secure, rate-limited, and deployable to AWS.

### 1.3 Non-Goals (for this prototype)

- User authentication / accounts.
- Bulk URL import.
- Custom domain names.
- Real-time streaming analytics.
- Link preview / unfurl before redirect.

---

## 2. System Architecture

```
┌─────────────────────────────────────────────────────────────────┐
│                        End User / Browser                        │
└──────────────────────┬──────────────────┬───────────────────────┘
                       │ Short URL visit   │ Dashboard / API call
                       ▼                   ▼
┌──────────────────────────────────────────────────────────────────┐
│                     AWS CloudFront (CDN)                          │
│   - React SPA (S3 origin)                                        │
│   - API requests forwarded to API Gateway                        │
└──────────┬────────────────────────────────────┬──────────────────┘
           │ /{code}                             │ /api/*
           ▼                                     ▼
┌─────────────────────────────────────────────────────────────────┐
│                  AWS API Gateway (HTTP API)                       │
│   - AWS WAF attached                                             │
│   - Usage Plans + API Keys for write endpoints                   │
│   - HTTPS only, CORS configured                                  │
└──────────────────────────────┬──────────────────────────────────┘
                               │
                               ▼
┌─────────────────────────────────────────────────────────────────┐
│                   AWS Lambda (Node.js 20.x)                       │
│   - Single function, Hono router                                 │
│   - IAM role: DynamoDB read/write (least privilege)              │
│   - Environment variables for config                             │
└──────────┬──────────────────────────────────┬───────────────────┘
           │                                   │
           ▼                                   ▼
┌──────────────────────┐           ┌───────────────────────────────┐
│  DynamoDB: url-links  │           │  DynamoDB: url-analytics       │
│  (URL metadata)       │           │  (per-click event records)     │
└──────────────────────┘           └───────────────────────────────┘
```

### 2.1 Component Responsibilities

| Component | Responsibility |
|-----------|---------------|
| CloudFront | CDN for React SPA; forwards `/api/*` and `/{code}` to API Gateway |
| API Gateway | TLS termination, WAF, rate limiting, routing to Lambda |
| Lambda | Business logic: shorten, redirect, analytics, dashboard API |
| DynamoDB `url-links` | Stores URL metadata (original URL, alias, expiry, management token) |
| DynamoDB `url-analytics` | Stores per-click analytics events |
| S3 | Hosts compiled React SPA |
| WAF | Blocks malicious traffic at the edge |

### 2.2 Request Flows

**Shorten a URL:**
```
Client → POST /api/links → Lambda → validate URL → generate/validate code
       → write to url-links table → return { shortUrl, code, managementToken }
```

**Redirect:**
```
Client → GET /{code} → Lambda → read url-links → check expiry
       → async write to url-analytics → 302 redirect to originalUrl
```

**Analytics Dashboard:**
```
Client → GET /api/links/{code}/analytics [+ X-Management-Token] 
       → Lambda → query url-analytics → aggregate → return JSON
```

---

## 3. Data Model

### 3.1 Table: `url-links`

**Purpose**: Stores URL metadata. One item per short link.

| Attribute | Type | Description |
|-----------|------|-------------|
| `code` (PK) | String | Short code or custom alias (e.g. `abc123`) |
| `originalUrl` | String | Full destination URL |
| `createdAt` | String | ISO 8601 creation timestamp |
| `expiresAt` | Number | Unix epoch seconds (DynamoDB TTL attribute). Null if no expiry. |
| `managementToken` | String | UUID v4. Required to view analytics and delete the link. |
| `clickCount` | Number | Atomic counter incremented on each redirect. |
| `creatorIpHash` | String | SHA-256 of creator IP. For abuse tracking only. |
| `isCustomAlias` | Boolean | True if the user supplied the alias. |

**Access Patterns:**
- Resolve short code → `GetItem(code)` — primary redirect path
- Delete link → `DeleteItem(code)` with token check in Lambda

### 3.2 Table: `url-analytics`

**Purpose**: Stores one item per click event.

| Attribute | Type | Description |
|-----------|------|-------------|
| `pk` (PK) | String | `LINK#{code}` |
| `sk` (SK) | String | `CLICK#{timestamp}#{randomSuffix}` — ensures uniqueness |
| `timestamp` | String | ISO 8601 click timestamp |
| `ipHash` | String | SHA-256 of visitor IP |
| `userAgent` | String | Raw User-Agent header |
| `deviceType` | String | Derived: `mobile`, `tablet`, `desktop`, `bot` |
| `referrer` | String | Referer header value (empty string if direct) |
| `country` | String | ISO 3166-1 alpha-2 country code (from CloudFront `CloudFront-Viewer-Country` header) |

**GSI: `code-timestamp-index`**
- PK: `pk`, SK: `timestamp`
- Enables time-range queries for analytics

**Access Patterns:**
- All clicks for a code → `Query(pk = "LINK#{code}")`
- Clicks in time range → `Query(pk = "LINK#{code}", sk BETWEEN ...)`

### 3.3 DynamoDB TTL

- `url-links` table has TTL enabled on the `expiresAt` attribute.
- Items are automatically deleted within ~48 hours of expiry (DynamoDB TTL guarantee).
- Lambda also checks expiry at redirect time to handle the deletion delay window.

---

## 4. API Contract

Base URL: `https://{api-id}.execute-api.{region}.amazonaws.com`  
All API responses are `Content-Type: application/json`.

### 4.1 `POST /api/links` — Create Short Link

**Request Headers:**
```
x-api-key: {api-key}
Content-Type: application/json
```

**Request Body:**
```json
{
  "url": "https://www.example.com/very/long/path?with=params",
  "customAlias": "my-link",       // optional, 3–50 chars [a-zA-Z0-9_-]
  "expiresAt": "2025-12-31T23:59:59Z"  // optional, ISO 8601
}
```

**Success Response `201 Created`:**
```json
{
  "code": "my-link",
  "shortUrl": "https://{domain}/my-link",
  "originalUrl": "https://www.example.com/very/long/path?with=params",
  "expiresAt": "2025-12-31T23:59:59Z",
  "managementToken": "550e8400-e29b-41d4-a716-446655440000",
  "createdAt": "2024-12-10T10:00:00Z"
}
```

**Error Responses:**
| Status | Code | Condition |
|--------|------|-----------|
| 400 | `INVALID_URL` | URL fails validation (bad scheme, malformed) |
| 400 | `INVALID_ALIAS` | Alias fails regex or length check |
| 400 | `ALIAS_RESERVED` | Alias collides with a system route (`api`, `health`) |
| 409 | `ALIAS_TAKEN` | Custom alias already exists |
| 409 | `CODE_COLLISION` | Random code collision after 3 retries (rare) |
| 422 | `EXPIRY_IN_PAST` | `expiresAt` is before current time |
| 429 | `RATE_LIMITED` | Exceeds 20 creations/IP/hour |

---

### 4.2 `GET /{code}` — Redirect

**No headers required.**

**Success: `302 Found`**
```
Location: https://www.example.com/very/long/path?with=params
Cache-Control: no-store
```

**Error Responses:**
| Status | Condition |
|--------|-----------|
| 404 | Code does not exist |
| 410 | Code exists but has expired (`Gone`) |

---

### 4.3 `GET /api/links/{code}/analytics` — Analytics Dashboard Data

**Request Headers:**
```
x-management-token: {managementToken}
```

**Success Response `200 OK`:**
```json
{
  "code": "my-link",
  "originalUrl": "https://www.example.com/...",
  "createdAt": "2024-12-10T10:00:00Z",
  "expiresAt": "2025-12-31T23:59:59Z",
  "totalClicks": 142,
  "uniqueVisitors": 98,
  "clicksByDay": [
    { "date": "2024-12-10", "count": 42 },
    { "date": "2024-12-11", "count": 100 }
  ],
  "topReferrers": [
    { "referrer": "https://twitter.com", "count": 60 },
    { "referrer": "direct", "count": 82 }
  ],
  "deviceBreakdown": {
    "mobile": 70,
    "desktop": 60,
    "tablet": 10,
    "bot": 2
  },
  "topCountries": [
    { "country": "US", "count": 100 },
    { "country": "GB", "count": 42 }
  ]
}
```

**Error Responses:**
| Status | Condition |
|--------|-----------|
| 401 | Missing or invalid management token |
| 404 | Code does not exist |

---

### 4.4 `DELETE /api/links/{code}` — Delete Link

**Request Headers:**
```
x-api-key: {api-key}
x-management-token: {managementToken}
```

**Success: `204 No Content`**

**Error Responses:**
| Status | Condition |
|--------|-----------|
| 401 | Invalid management token |
| 404 | Code not found |

---

### 4.5 `GET /health` — Health Check

**Success Response `200 OK`:**
```json
{ "status": "ok", "timestamp": "2024-12-10T10:00:00Z" }
```

---

## 5. Core Feature Specifications

### 5.1 Short Code Generation

```
Algorithm:
1. If customAlias provided:
   a. Validate regex: ^[a-zA-Z0-9_-]{3,50}$
   b. Check against reserved words list
   c. GetItem from url-links — if exists, return 409
   d. Use alias as code
2. Else:
   a. Generate 6-char random code from [a-zA-Z0-9]
   b. GetItem — if exists, retry up to 3 times
   c. If 3 collisions, return 409
3. Write item to url-links table
4. Return code
```

**Reserved codes (aliases blocked):**
`api`, `health`, `static`, `dashboard`, `admin`, `login`, `logout`, `favicon.ico`

### 5.2 URL Validation

```
Rules (applied in order):
1. Must be a non-empty string
2. Must parse as a valid URL (URL constructor)
3. Scheme must be "http" or "https" only
4. Hostname must exist and not be localhost / private IP ranges
   (blocks: 127.x.x.x, 10.x.x.x, 172.16-31.x.x, 192.168.x.x)
5. URL length ≤ 2048 characters
```

### 5.3 Expiry Handling

```
On creation:
- If expiresAt provided: validate it is a future ISO 8601 datetime
- Convert to Unix epoch seconds for DynamoDB TTL field
- Store ISO 8601 string in expiresAt for API responses

On redirect:
- After GetItem, check: if item.expiresAt < now → return 410 Gone
- (Belt-and-suspenders: DynamoDB TTL may not have fired yet)
```

### 5.4 Rate Limiting

Enforced at two layers:

1. **API Gateway Usage Plan**: 20 requests/second burst, 10 requests/second steady for `/api/links POST`.
2. **AWS WAF Rate Rule**: 20 requests per 5-minute window per IP for the create endpoint.

---

## 6. Analytics Specification

### 6.1 Data Collection (on every redirect)

Collected synchronously (before 302 response — acceptable latency ~5ms DDB write):

| Field | Source |
|-------|--------|
| `timestamp` | `new Date().toISOString()` |
| `ipHash` | SHA-256(`X-Forwarded-For` first IP) |
| `userAgent` | `User-Agent` header |
| `deviceType` | Parsed from User-Agent via `ua-parser-js` |
| `referrer` | `Referer` header or empty string |
| `country` | `CloudFront-Viewer-Country` header (injected by CloudFront) |

Additionally, `clickCount` on the `url-links` item is atomically incremented via `UpdateItem` with `ADD clickCount 1`.

### 6.2 Aggregation Logic (at query time)

The analytics endpoint queries all click records for a code and computes:

- **Total clicks**: Count of all records.
- **Unique visitors**: Count of distinct `ipHash` values.
- **Clicks by day**: Group by `timestamp.slice(0, 10)`, count per group.
- **Top referrers**: Group by `referrer`, count per group, sort desc, top 10.
- **Device breakdown**: Group by `deviceType`, count per group.
- **Top countries**: Group by `country`, count per group, sort desc, top 10.

### 6.3 Privacy

- Raw IP addresses are **never stored**. Only SHA-256 hashes are persisted.
- User-Agent strings are stored as-is (non-PII per most privacy frameworks).
- No cookies or fingerprinting used.

---

## 7. Frontend Specification

### 7.1 Stack

- **React 18** with **TypeScript**
- **Vite** as build tool
- **TailwindCSS** for styling
- **React Query (TanStack Query)** for API data fetching and caching
- **React Router** for client-side routing

### 7.2 Pages & Components

#### Page: Home (`/`)
- Input field for long URL
- Input field for optional custom alias
- Date/time picker for optional expiry
- "Shorten" button → calls `POST /api/links`
- On success: display short URL with copy-to-clipboard button, management token (with warning to save it)

#### Page: Analytics (`/analytics/:code`)
- Accepts management token via input or URL query param (never in URL path in production)
- Displays:
  - Summary cards: total clicks, unique visitors
  - Line chart: clicks by day (Recharts)
  - Bar chart: top referrers
  - Pie chart: device breakdown
  - Table: top countries

#### Component: Link Card
- Displays short URL, original URL, creation date, expiry, copy button
- Delete button (requires management token confirmation)

### 7.3 API Integration

All API calls go through a typed API client (`src/api/client.ts`) that:
- Attaches `x-api-key` from environment variable `VITE_API_KEY`
- Handles error responses and maps them to typed error objects
- Uses `axios` or `fetch` with full TypeScript types matching the API contract

---

## 8. Infrastructure Specification

### 8.1 AWS CDK Stack Structure

```
infra/
├── bin/
│   └── app.ts               # CDK app entry point
└── lib/
    ├── dynamodb-stack.ts    # DynamoDB tables
    ├── lambda-stack.ts      # Lambda function + IAM role
    ├── apigw-stack.ts       # API Gateway + WAF
    └── frontend-stack.ts    # S3 + CloudFront
```

### 8.2 DynamoDB Configuration

| Setting | Value |
|---------|-------|
| Billing Mode | PAY_PER_REQUEST (on-demand) |
| Encryption | AWS managed key (SSE enabled) |
| Point-in-Time Recovery | Enabled |
| TTL Attribute (`url-links`) | `expiresAt` |
| Streams | Disabled (not needed for prototype) |

### 8.3 Lambda Configuration

| Setting | Value |
|---------|-------|
| Runtime | Node.js 20.x |
| Memory | 256 MB |
| Timeout | 10 seconds |
| Architecture | arm64 (Graviton2 — 20% cheaper, faster cold start) |
| Environment Variables | `LINKS_TABLE`, `ANALYTICS_TABLE`, `ALLOWED_ORIGIN` |
| IAM Policy | `dynamodb:GetItem`, `PutItem`, `UpdateItem`, `DeleteItem`, `Query` on specific table ARNs only |

### 8.4 API Gateway Configuration

| Setting | Value |
|---------|-------|
| Type | HTTP API (not REST API — lower cost, lower latency) |
| Stage | `$default` (auto-deploy) |
| CORS | Restricted to CloudFront domain in production |
| Throttle | 500 req/s burst, 100 req/s steady |
| WAF | AWS Managed Rules + custom IP rate rule |

### 8.5 Frontend Deployment

| Setting | Value |
|---------|-------|
| S3 Bucket | Private, accessed only via CloudFront OAC |
| CloudFront | HTTPS only, HTTP→HTTPS redirect, gzip+brotli |
| Cache Policy | Static assets: 1 year; `index.html`: no-cache |
| Custom Error | 404 → `index.html` (SPA routing support) |

---

## 9. Security Specification

### 9.1 Threat Model Summary

| Threat | Mitigation |
|--------|-----------|
| Open redirect abuse (shorten malicious URLs) | URL scheme + private IP validation |
| Alias injection / path traversal | Strict regex on alias input |
| Spam link creation | WAF rate rule + API key |
| Analytics manipulation | Management token per link |
| Data exfiltration via DynamoDB | IAM least privilege, no raw IPs stored |
| XSS in dashboard | React escapes by default; no `dangerouslySetInnerHTML` |
| CSRF | API key + management token; no cookie-based auth |
| Enumeration of short codes | Codes are random 6-char; no sequential IDs |
| Lambda over-privilege | Scoped IAM policy per table, per action |

### 9.2 Secrets Management

- No secrets in source code.
- API key managed in API Gateway, not stored in Lambda.
- DynamoDB access via IAM role assumption (no static credentials).
- Frontend API key stored in environment variable at build time (acceptable for a public API key; not a secret in the cryptographic sense).

---

## 10. Three Engineering Scenarios

### Scenario A: Greenfield — Core URL Shortener (New System)

**Requirement**: Build the URL creation, storage, and redirect flow from scratch.

**Decomposition:**

| Task | Description | Depends On |
|------|-------------|-----------|
| T1 | Scaffold Lambda project (Hono router, TypeScript) | — |
| T2 | Implement URL validation module | T1 |
| T3 | Implement short code generation with collision handling | T1 |
| T4 | Implement `POST /api/links` handler | T2, T3 |
| T5 | Implement `GET /{code}` redirect handler | T3 |
| T6 | Write unit tests for T2, T3, T4, T5 | T4, T5 |
| T7 | CDK: DynamoDB tables | — |
| T8 | CDK: Lambda + API Gateway | T7 |
| T9 | Integration test: end-to-end shorten + redirect | T8 |

**Acceptance Criteria:**
- POST /api/links with a valid URL returns 201 with a short URL.
- GET /{code} returns 302 with correct Location header.
- GET /{nonexistent} returns 404.
- GET /{expired} returns 410.
- POST /api/links with `javascript:` URL returns 400.

---

### Scenario B: Brownfield — Add Analytics to Existing Redirect Flow

**Requirement**: The redirect handler exists but records no data. Add per-click analytics without increasing redirect latency.

**Impact Analysis:**
- `GET /{code}` handler — modified to write analytics event.
- `url-analytics` DynamoDB table — new resource, no schema migration needed (DynamoDB is schemaless).
- `POST /api/links/{code}/analytics` — new endpoint added.
- IAM role — updated to add `PutItem` on `url-analytics` table and `Query` on its GSI.
- No changes to `url-links` table schema (only `clickCount` counter added via `UpdateItem`).

**Decomposition:**

| Task | Description | Risk |
|------|-------------|------|
| T10 | Create `url-analytics` DynamoDB table in CDK | Low |
| T11 | Implement analytics write in redirect handler (sync, with try/catch so failure doesn't break redirect) | Medium — must not block 302 |
| T12 | Implement `GET /api/links/{code}/analytics` handler with aggregation | Medium — query performance |
| T13 | Add `Query` permission to Lambda IAM policy | Low |
| T14 | Unit tests for aggregation logic | Low |
| T15 | Load test: redirect latency before/after analytics write | Medium |

**Acceptance Criteria:**
- Redirect latency p99 increase < 20ms after adding analytics write.
- Analytics endpoint returns correct click count after 10 test redirects.
- Analytics write failure does not cause redirect to return non-302 response.

---

### Scenario C: Ambiguous — "Make the Links More Secure"

**Requirement (as given)**: *"We want to make the short links more secure."*

**Ambiguity Analysis:**

This requirement is intentionally vague. "More secure" could mean:

| Interpretation | Likely? | Decision |
|----------------|---------|----------|
| Prevent creation of malicious destination URLs | High | ✅ Implement URL validation (blocklist schemes, private IPs) |
| Prevent unauthorized deletion of links | High | ✅ Implement management token |
| Prevent enumeration of codes | Medium | ✅ Use random codes, not sequential |
| Prevent analytics access by non-owners | High | ✅ Management token on analytics endpoint |
| Add HTTPS-only enforcement | Medium | ✅ Already in API Gateway |
| Add link password protection (click requires a password) | Low | ❌ Out of scope — not requested, adds friction |
| Scan destination URLs against a malware database | Medium | ⚠️ Noted as OQ, deferred |

**Normalized Requirement:**
> "Ensure that (a) only valid, non-malicious destination URLs can be shortened, (b) only the link creator can view analytics or delete their link, and (c) short codes are not predictable."

**Decomposition:**

| Task | Description |
|------|-------------|
| T16 | Implement URL scheme + private IP validation |
| T17 | Implement management token: generate UUID on creation, store hashed in DDB, validate on delete/analytics |
| T18 | Add reserved alias blocklist |
| T19 | Security-focused unit tests (all validation edge cases) |
| T20 | Document threat model in ASSUMPTIONS.md |

**Acceptance Criteria:**
- `javascript:alert(1)` URL → 400.
- `http://192.168.1.1` → 400.
- `DELETE /api/links/{code}` without token → 401.
- `DELETE /api/links/{code}` with wrong token → 401.
- `DELETE /api/links/{code}` with correct token → 204.

---

## 11. Testing Strategy

### 11.1 Test Layers

| Layer | Tool | Scope |
|-------|------|-------|
| Unit | Jest + ts-jest | URL validation, code generation, analytics aggregation, handler logic with mocked DDB |
| Integration | Jest + AWS SDK (real DDB local via `dynamodb-local` Docker) | Full handler flows against real DDB |
| E2E | Supertest or Hoppscotch | API contract verification against deployed stack |
| Load | Artillery | Redirect latency under 100 concurrent users |

### 11.2 Coverage Targets

- Unit test coverage: ≥ 80% lines on business logic modules.
- All API error codes have at least one test case.
- All three scenarios have dedicated test suites.

### 11.3 CI Quality Gates

```
On every PR:
1. TypeScript type check (tsc --noEmit)
2. ESLint (zero warnings policy)
3. Unit tests (must pass, coverage reported)
4. Dependency audit (npm audit --audit-level=moderate)
```

---

## 12. Risks & Trade-offs

| Risk | Likelihood | Impact | Mitigation |
|------|-----------|--------|-----------|
| DynamoDB TTL delay (up to 48h) causes expired links to still redirect | Medium | Medium | Double-check expiry in Lambda at redirect time |
| Analytics query performance degrades at high click volumes | Low (prototype scale) | Medium | Add GSI; consider time-range pagination |
| Lambda cold start adds latency to first request | Medium | Low | arm64 + 256MB reduces cold start; provisioned concurrency option available |
| Short code collision at scale | Low | Low | 56B combinations; retry logic handles rare collisions |
| Management token lost by user | High (user error) | Medium | Displayed once at creation; no recovery path (by design for anonymous use) |
| CloudFront caches 302 redirect despite `Cache-Control: no-store` | Low | High | Test explicitly; set CloudFront cache policy to forward all headers |
| WAF false positives blocking legitimate users | Low | Medium | Monitor WAF metrics; tunable rate thresholds |

---

*This specification was produced as part of the AI-Assisted Software Engineering assignment. All decisions are documented in `ASSUMPTIONS.md`. The engineer owns correctness, maintainability, and production readiness of all outputs.*
