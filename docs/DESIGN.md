# URL Shortener — Detailed System Design

**Version**: 1.0  
**Status**: Final  
**Last Updated**: 2024-12  
**Companion Docs**: `SPECIFICATION.md`, `ASSUMPTIONS.md`, `THREAT_MODEL.md`

---

## Table of Contents

1. [High-Level Architecture](#1-high-level-architecture)
2. [Component Breakdown](#2-component-breakdown)
3. [Data Flow Diagrams](#3-data-flow-diagrams)
4. [API Design](#4-api-design)
5. [Data Model Design](#5-data-model-design)
6. [Frontend Component Tree](#6-frontend-component-tree)
7. [Infrastructure Design](#7-infrastructure-design)
8. [Security Design](#8-security-design)
9. [Error Handling Design](#9-error-handling-design)
10. [Scalability & Performance Design](#10-scalability--performance-design)

---

## 1. High-Level Architecture

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                              PUBLIC INTERNET                                 │
└────────────────────────────────────┬────────────────────────────────────────┘
                                     │ HTTPS only
                                     ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                           AWS CloudFront (CDN)                               │
│                                                                              │
│  ┌─────────────────────────────┐    ┌────────────────────────────────────┐  │
│  │  Origin 1: S3 Bucket        │    │  Origin 2: API Gateway             │  │
│  │  React SPA (static assets)  │    │  Paths: /api/*, /{code}, /health   │  │
│  │  Cache: 1yr (assets)        │    │  Cache: DISABLED (no-store)        │  │
│  │         no-cache (index)    │    │                                    │  │
│  └─────────────────────────────┘    └────────────────────────────────────┘  │
│                                                                              │
│  Behaviors:                                                                  │
│    /api/*          → Origin 2 (API Gateway)                                 │
│    /{code}         → Origin 2 (API Gateway)                                 │
│    /health         → Origin 2 (API Gateway)                                 │
│    /* (default)    → Origin 1 (S3 SPA)                                      │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │
                   ┌────────────────┴─────────────────┐
                   │        AWS WAF (Web ACL)          │
                   │  - AWS Managed Rule Groups        │
                   │  - IP Rate Rule (create: 20/hr)   │
                   │  - Geo blocking (optional)        │
                   │  - Bad bot detection              │
                   └────────────────┬─────────────────┘
                                    │
┌───────────────────────────────────▼─────────────────────────────────────────┐
│                       AWS API Gateway (HTTP API)                             │
│                                                                              │
│  Routes:                                                                     │
│    POST   /api/links                  → Lambda (create)                     │
│    GET    /api/links/{code}/analytics → Lambda (analytics)                  │
│    DELETE /api/links/{code}           → Lambda (delete)                     │
│    GET    /{code}                     → Lambda (redirect)                   │
│    GET    /health                     → Lambda (health)                     │
│                                                                              │
│  Config:                                                                     │
│    - HTTPS only, TLS 1.2+                                                   │
│    - CORS: restricted to CloudFront domain                                  │
│    - Throttle: 500 req/s burst, 100 req/s steady                            │
│    - API Key required on write endpoints                                     │
└───────────────────────────────────┬─────────────────────────────────────────┘
                                    │ Invoke
                                    ▼
┌─────────────────────────────────────────────────────────────────────────────┐
│                      AWS Lambda Function                                     │
│                      Node.js 20.x | arm64 | 256MB | 10s timeout             │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                        Hono Router                                   │    │
│  │                                                                      │    │
│  │  ┌──────────────┐  ┌──────────────┐  ┌───────────────────────────┐  │    │
│  │  │  Middleware   │  │  Middleware   │  │       Middleware           │  │    │
│  │  │  requestId   │  │  logger      │  │  errorHandler             │  │    │
│  │  └──────────────┘  └──────────────┘  └───────────────────────────┘  │    │
│  │                                                                      │    │
│  │  ┌──────────────────────────────────────────────────────────────┐   │    │
│  │  │                      Route Handlers                          │   │    │
│  │  │                                                              │   │    │
│  │  │  POST /api/links         → createLinkHandler                │   │    │
│  │  │  GET  /{code}            → redirectHandler                  │   │    │
│  │  │  GET  /api/links/:code/  │                                  │   │    │
│  │  │       analytics          → analyticsHandler                 │   │    │
│  │  │  DELETE /api/links/:code → deleteLinkHandler                │   │    │
│  │  │  GET  /health            → healthHandler                    │   │    │
│  │  └──────────────────────────────────────────────────────────────┘   │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                      Service Layer                                   │    │
│  │                                                                      │    │
│  │  ┌──────────────┐  ┌──────────────┐  ┌──────────────────────────┐  │    │
│  │  │  LinkService  │  │AnalyticsService│ │   ValidationService     │  │    │
│  │  └──────────────┘  └──────────────┘  └──────────────────────────┘  │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
│                                                                              │
│  ┌─────────────────────────────────────────────────────────────────────┐    │
│  │                      Repository Layer (DynamoDB)                     │    │
│  │                                                                      │    │
│  │  ┌──────────────────────┐       ┌────────────────────────────────┐  │    │
│  │  │  LinkRepository       │       │  AnalyticsRepository           │  │    │
│  │  │  (url-links table)    │       │  (url-analytics table)         │  │    │
│  │  └──────────────────────┘       └────────────────────────────────┘  │    │
│  └─────────────────────────────────────────────────────────────────────┘    │
└──────────────────────────┬─────────────────────┬───────────────────────────┘
                           │ IAM Role             │ IAM Role
                           ▼                      ▼
              ┌────────────────────┐   ┌──────────────────────────┐
              │  DynamoDB          │   │  DynamoDB                 │
              │  url-links         │   │  url-analytics            │
              │                    │   │                           │
              │  PK: code          │   │  PK: LINK#{code}          │
              │  TTL: expiresAt    │   │  SK: CLICK#{ts}#{rand}    │
              └────────────────────┘   └──────────────────────────┘
```

---

## 2. Component Breakdown

### 2.1 Frontend Components

```
React Application (Vite + TypeScript)
│
├── src/
│   ├── main.tsx                    # App entry, React root
│   ├── App.tsx                     # Router setup
│   │
│   ├── pages/
│   │   ├── HomePage.tsx            # URL shortening form
│   │   └── AnalyticsPage.tsx       # Analytics dashboard
│   │
│   ├── components/
│   │   ├── ShortenForm/
│   │   │   ├── ShortenForm.tsx     # Main form component
│   │   │   ├── UrlInput.tsx        # URL input with validation
│   │   │   ├── AliasInput.tsx      # Optional alias field
│   │   │   └── ExpiryPicker.tsx    # Optional datetime picker
│   │   │
│   │   ├── ResultCard/
│   │   │   ├── ResultCard.tsx      # Displays created short URL
│   │   │   ├── CopyButton.tsx      # Copy-to-clipboard
│   │   │   └── TokenDisplay.tsx    # Management token (shown once)
│   │   │
│   │   ├── analytics/
│   │   │   ├── SummaryCards.tsx    # Total clicks, unique visitors
│   │   │   ├── ClicksChart.tsx     # Recharts line chart (clicks/day)
│   │   │   ├── ReferrersChart.tsx  # Bar chart (top referrers)
│   │   │   ├── DevicePieChart.tsx  # Pie chart (device breakdown)
│   │   │   └── CountryTable.tsx    # Sorted table (top countries)
│   │   │
│   │   └── shared/
│   │       ├── ErrorBoundary.tsx
│   │       ├── LoadingSpinner.tsx
│   │       └── ErrorMessage.tsx
│   │
│   ├── api/
│   │   ├── client.ts               # Typed fetch wrapper (base URL, headers)
│   │   ├── links.ts                # createLink(), deleteLink()
│   │   └── analytics.ts            # getAnalytics()
│   │
│   ├── hooks/
│   │   ├── useCreateLink.ts        # TanStack Query mutation
│   │   ├── useAnalytics.ts         # TanStack Query fetch
│   │   └── useDeleteLink.ts        # TanStack Query mutation
│   │
│   ├── types/
│   │   ├── link.ts                 # CreateLinkRequest, CreateLinkResponse
│   │   └── analytics.ts            # AnalyticsResponse, ClicksByDay, etc.
│   │
│   └── utils/
│       ├── clipboard.ts            # copyToClipboard helper
│       └── date.ts                 # formatDate, formatExpiry helpers
```

### 2.2 Backend Components

```
Lambda Function (Node.js + TypeScript + Hono)
│
├── src/
│   ├── index.ts                    # Lambda handler entry, Hono app init
│   │
│   ├── routes/
│   │   ├── links.ts                # POST /api/links, DELETE /api/links/:code
│   │   ├── redirect.ts             # GET /:code
│   │   ├── analytics.ts            # GET /api/links/:code/analytics
│   │   └── health.ts               # GET /health
│   │
│   ├── handlers/
│   │   ├── createLink.ts           # Orchestrates: validate → generate → store
│   │   ├── redirectLink.ts         # Orchestrates: lookup → check expiry → 302
│   │   ├── getAnalytics.ts         # Orchestrates: auth → query → aggregate
│   │   └── deleteLink.ts           # Orchestrates: auth → delete
│   │
│   ├── services/
│   │   ├── LinkService.ts          # Business logic: create, resolve, delete
│   │   ├── AnalyticsService.ts     # Business logic: record click, aggregate
│   │   └── ValidationService.ts    # URL validation, alias validation
│   │
│   ├── repositories/
│   │   ├── LinkRepository.ts       # DynamoDB CRUD for url-links table
│   │   └── AnalyticsRepository.ts  # DynamoDB write/query for url-analytics
│   │
│   ├── middleware/
│   │   ├── requestId.ts            # Attach X-Request-ID to every request
│   │   ├── logger.ts               # Structured JSON logging
│   │   └── errorHandler.ts         # Catch-all error → JSON response mapper
│   │
│   ├── utils/
│   │   ├── codeGenerator.ts        # Random 6-char code generator
│   │   ├── hashIp.ts               # SHA-256 IP hashing
│   │   ├── parseDevice.ts          # ua-parser-js wrapper
│   │   └── tokenGenerator.ts       # UUID v4 management token
│   │
│   └── types/
│       ├── link.ts                 # LinkItem, CreateLinkInput, etc.
│       └── analytics.ts            # AnalyticsEvent, AggregatedAnalytics, etc.
│
└── infra/                          # AWS CDK (separate package)
    ├── bin/app.ts
    └── lib/
        ├── DynamoDbStack.ts
        ├── LambdaStack.ts
        ├── ApiGatewayStack.ts
        └── FrontendStack.ts
```

### 2.3 Infrastructure Components

```
AWS Account
│
├── CloudFront Distribution
│   ├── Origin 1: S3 (SPA)
│   ├── Origin 2: API Gateway
│   └── Web ACL: WAF rules
│
├── S3 Bucket (frontend assets)
│   └── OAC (Origin Access Control) — CloudFront only
│
├── API Gateway (HTTP API)
│   ├── Routes (5 total)
│   ├── Usage Plan + API Key
│   └── Lambda integration
│
├── Lambda Function
│   ├── Execution Role (IAM)
│   │   ├── dynamodb:GetItem     → url-links ARN
│   │   ├── dynamodb:PutItem     → url-links ARN
│   │   ├── dynamodb:UpdateItem  → url-links ARN
│   │   ├── dynamodb:DeleteItem  → url-links ARN
│   │   ├── dynamodb:PutItem     → url-analytics ARN
│   │   └── dynamodb:Query       → url-analytics ARN + GSI ARN
│   └── Environment Variables
│       ├── LINKS_TABLE
│       ├── ANALYTICS_TABLE
│       ├── ALLOWED_ORIGIN
│       └── AWS_REGION (auto-injected)
│
├── DynamoDB Table: url-links
│   ├── Billing: PAY_PER_REQUEST
│   ├── SSE: AWS managed key
│   ├── PITR: enabled
│   └── TTL: expiresAt attribute
│
└── DynamoDB Table: url-analytics
    ├── Billing: PAY_PER_REQUEST
    ├── SSE: AWS managed key
    ├── PITR: enabled
    └── GSI: code-timestamp-index (pk + timestamp)
```

---

## 3. Data Flow Diagrams

### 3.1 Create Short Link

```
Client (Browser)
    │
    │  POST /api/links
    │  Headers: x-api-key: {key}
    │  Body: { url, customAlias?, expiresAt? }
    │
    ▼
CloudFront
    │  Forwards to API Gateway (no caching on POST)
    ▼
AWS WAF
    │  Check: IP rate rule (20/hr per IP)
    │  Check: AWS Managed Rules (SQLi, XSS patterns)
    │  → BLOCK if rate exceeded → 429
    ▼
API Gateway
    │  Check: x-api-key present and valid
    │  → REJECT if missing → 403
    │  Invoke Lambda
    ▼
Lambda → createLinkHandler
    │
    ├─► ValidationService.validateUrl(url)
    │       ├── Check non-empty
    │       ├── Parse with URL constructor
    │       ├── Assert scheme ∈ {http, https}
    │       ├── Assert hostname not in private IP ranges
    │       ├── Assert length ≤ 2048
    │       └── → 400 INVALID_URL if any check fails
    │
    ├─► [if customAlias provided]
    │   ValidationService.validateAlias(alias)
    │       ├── Assert regex ^[a-zA-Z0-9_-]{3,50}$
    │       ├── Assert not in RESERVED_WORDS list
    │       └── → 400 INVALID_ALIAS / ALIAS_RESERVED if fails
    │
    ├─► [if expiresAt provided]
    │   ValidationService.validateExpiry(expiresAt)
    │       ├── Parse as ISO 8601
    │       └── Assert > Date.now()
    │           → 422 EXPIRY_IN_PAST if fails
    │
    ├─► LinkService.generateCode(customAlias?)
    │       ├── If customAlias: check existence → 409 ALIAS_TAKEN
    │       └── Else: generate random 6-char, retry ≤ 3 on collision
    │           → 409 CODE_COLLISION after 3 failures
    │
    ├─► tokenGenerator.generate() → UUID v4 (management token)
    │
    ├─► hashIp(X-Forwarded-For) → creatorIpHash
    │
    ├─► LinkRepository.create({
    │       code, originalUrl, createdAt, expiresAt,
    │       managementToken, clickCount: 0, creatorIpHash, isCustomAlias
    │   })
    │   DynamoDB PutItem (condition: attribute_not_exists(code))
    │
    └─► Return 201:
        {
          code, shortUrl, originalUrl,
          expiresAt, managementToken, createdAt
        }
```

---

### 3.2 Redirect (Critical Path)

```
Client (Browser)
    │
    │  GET /{code}
    │  Headers: User-Agent, Referer, (CloudFront-Viewer-Country injected)
    ▼
CloudFront
    │  Cache-Control: no-store on response → never caches
    │  Injects: CloudFront-Viewer-Country header
    ▼
AWS WAF
    │  Check: redirect rate rule (200/IP/min)
    ▼
API Gateway → Lambda → redirectHandler
    │
    ├─► LinkRepository.getByCode(code)
    │       DynamoDB GetItem → { item } or null
    │       → 404 if null
    │
    ├─► Check expiry:
    │       if item.expiresAt && item.expiresAt < Date.now()/1000
    │       → 410 Gone
    │
    ├─► [Awaited in parallel, capped at 1000 ms; failures logged, never surfaced]
    │   Promise.race([Promise.allSettled([
    │     AnalyticsRepository.recordClick({
    │       pk: `LINK#${code}`,
    │       sk: `CLICK#${timestamp}#${nanoid(6)}`,
    │       timestamp, ipHash, userAgent, deviceType, referrer, country
    │     }),
    │     LinkRepository.incrementClickCount(code)
    │   ]), timeout(1000ms)]) ← analytics failure or slowness never breaks redirect
    │
    └─► Return 302:
        Location: {originalUrl}
        Cache-Control: no-store
```

> **Design note (revised in TASK-014)**: The analytics writes are awaited, in parallel, before the 302 is returned. An earlier draft of this design used fire-and-forget on the assumption that in-flight promises complete after the response is sent. That is not how Lambda behaves: the execution environment is frozen as soon as the handler returns, so un-awaited writes are suspended and lost if that environment is not reused. The wait is capped at 1000 ms (raised from 200 ms after cold-start writes on Lambda measured ~300 ms) and every error is caught and logged, so a slow or failing analytics write can never break a redirect. The cost is one parallel DynamoDB round trip (~5–10 ms). See ASSUMPTIONS.md (A2).

---

### 3.3 Analytics Dashboard

```
Client (Browser / React)
    │
    │  GET /api/links/{code}/analytics
    │  Headers: x-management-token: {token}
    ▼
CloudFront → API Gateway → Lambda → analyticsHandler
    │
    ├─► Validate x-management-token header present
    │       → 401 if missing
    │
    ├─► LinkRepository.getByCode(code)
    │       → 404 if not found
    │
    ├─► Compare token:
    │       sha256(incomingToken) === item.managementTokenHash
    │       → 401 if mismatch
    │
    ├─► AnalyticsRepository.queryAllClicks(code)
    │       DynamoDB Query: pk = "LINK#{code}"
    │       Paginate if >1MB result set
    │
    ├─► AnalyticsService.aggregate(clicks, linkItem):
    │       ├── totalClicks     = clicks.length
    │       ├── uniqueVisitors  = new Set(clicks.map(c => c.ipHash)).size
    │       ├── clicksByDay     = groupBy(c => c.timestamp.slice(0,10))
    │       ├── topReferrers    = groupBy(c => c.referrer || 'direct'), top 10
    │       ├── deviceBreakdown = groupBy(c => c.deviceType)
    │       └── topCountries    = groupBy(c => c.country), top 10
    │
    └─► Return 200: AggregatedAnalytics JSON
```

> **Security note**: The management token is compared as a hash (`sha256(incoming) === stored_hash`). The raw token is never stored in DynamoDB, so a DynamoDB table scan or breach does not expose tokens. This mirrors the same principle as password hashing.

---

### 3.4 Delete Link

```
Client
    │
    │  DELETE /api/links/{code}
    │  Headers: x-api-key: {key}, x-management-token: {token}
    ▼
API Gateway (checks x-api-key) → Lambda → deleteLinkHandler
    │
    ├─► LinkRepository.getByCode(code) → 404 if not found
    │
    ├─► Validate token (same hash comparison as analytics)
    │       → 401 if mismatch
    │
    ├─► LinkRepository.delete(code)
    │       DynamoDB DeleteItem
    │
    │   NOTE: Analytics events for this code are intentionally NOT deleted.
    │   They are orphaned data with no PII. If needed, a background job
    │   can clean them (out of scope for prototype).
    │
    └─► Return 204 No Content
```

---

## 4. API Design

### 4.1 Complete API Surface

```
Base URL: https://{cloudfront-domain}
All requests/responses: Content-Type: application/json
```

#### Endpoint 1: Create Short Link
```
POST /api/links

Request:
  Headers:
    x-api-key: string (required)
    Content-Type: application/json

  Body:
    {
      "url":          string   (required)  Max 2048 chars, http/https only
      "customAlias":  string?  (optional)  ^[a-zA-Z0-9_-]{3,50}$
      "expiresAt":    string?  (optional)  ISO 8601, must be in the future
    }

Response 201:
    {
      "code":            string   Short code or custom alias
      "shortUrl":        string   Full short URL (https://domain/code)
      "originalUrl":     string   The submitted URL
      "expiresAt":       string?  ISO 8601 or null
      "managementToken": string   UUID v4 — save this, shown only once
      "createdAt":       string   ISO 8601
    }

Errors:
  400 { "error": "INVALID_URL",      "message": "..." }
  400 { "error": "INVALID_ALIAS",    "message": "..." }
  400 { "error": "ALIAS_RESERVED",   "message": "..." }
  409 { "error": "ALIAS_TAKEN",      "message": "..." }
  409 { "error": "CODE_COLLISION",   "message": "..." }
  422 { "error": "EXPIRY_IN_PAST",   "message": "..." }
  429 { "error": "RATE_LIMITED",     "message": "..." }
```

#### Endpoint 2: Redirect
```
GET /{code}

Request:
  No auth required.
  Headers forwarded by CloudFront:
    User-Agent
    Referer
    CloudFront-Viewer-Country

Response 302:
  Location: {originalUrl}
  Cache-Control: no-store

Errors:
  404 { "error": "NOT_FOUND",  "message": "Short code does not exist" }
  410 { "error": "EXPIRED",    "message": "This link has expired" }
```

#### Endpoint 3: Get Analytics
```
GET /api/links/{code}/analytics

Request:
  Headers:
    x-management-token: string (required)

Response 200:
    {
      "code":           string
      "originalUrl":    string
      "createdAt":      string
      "expiresAt":      string | null
      "totalClicks":    number
      "uniqueVisitors": number
      "clicksByDay": [
        { "date": "YYYY-MM-DD", "count": number }
      ],
      "topReferrers": [
        { "referrer": string, "count": number }
      ],
      "deviceBreakdown": {
        "mobile":  number,
        "desktop": number,
        "tablet":  number,
        "bot":     number
      },
      "topCountries": [
        { "country": "US", "count": number }
      ]
    }

Errors:
  401 { "error": "UNAUTHORIZED", "message": "Invalid or missing token" }
  404 { "error": "NOT_FOUND",    "message": "..." }
```

#### Endpoint 4: Delete Link
```
DELETE /api/links/{code}

Request:
  Headers:
    x-api-key: string (required)
    x-management-token: string (required)

Response 204: (empty body)

Errors:
  401 { "error": "UNAUTHORIZED", "message": "..." }
  404 { "error": "NOT_FOUND",    "message": "..." }
```

#### Endpoint 5: Health Check
```
GET /health

Response 200:
    { "status": "ok", "timestamp": "ISO-8601" }
```

### 4.2 Consistent Error Envelope

Every error response follows this shape:
```json
{
  "error":     "MACHINE_READABLE_CODE",
  "message":   "Human-readable explanation",
  "requestId": "uuid"
}
```

The `requestId` is injected by the `requestId` middleware and also returned as the `X-Request-ID` response header, enabling distributed tracing.

### 4.3 Header Policy Summary

| Header | Direction | Purpose |
|--------|-----------|---------|
| `x-api-key` | Request → APIGW | Abuse prevention on write endpoints |
| `x-management-token` | Request → Lambda | Link ownership proof |
| `X-Request-ID` | Response | Tracing / support |
| `Cache-Control: no-store` | Response (redirect) | Prevent caching of 302s |
| `CloudFront-Viewer-Country` | CloudFront → Lambda | Country analytics without geo-IP DB |
| `X-Forwarded-For` | APIGW → Lambda | Real client IP for hashing |

---

## 5. Data Model Design

### 5.1 Table: `url-links`

**Table design:**
```
Partition Key: code (String)   e.g. "abc123" or "my-custom-alias"
No sort key (single record per code)

Attributes:
  code              String     PK. The short code.
  originalUrl       String     The destination URL.
  createdAt         String     ISO 8601 creation time.
  expiresAt         Number     Unix epoch seconds. DynamoDB TTL attribute.
                               NULL / absent = no expiry.
  managementTokenHash String   SHA-256(raw management token).
                               Raw token is NEVER stored.
  clickCount        Number     Atomically incremented on each redirect.
  creatorIpHash     String     SHA-256(X-Forwarded-For). Abuse tracking only.
  isCustomAlias     Boolean    true if user-supplied alias.

DynamoDB Settings:
  Billing Mode:   PAY_PER_REQUEST
  Encryption:     SSE with AWS managed key
  PITR:           Enabled
  TTL Attribute:  expiresAt
```

**Why no sort key?** Each short code is globally unique. GetItem by PK alone is O(1) and the fastest possible DynamoDB operation — critical for the redirect hot path.

**Why store tokenHash not token?** Same principle as password hashing. If the DynamoDB table is ever read by an unauthorized party (misconfigured IAM, insider threat), raw tokens cannot be used to manage links. See Threat Model.

### 5.2 Table: `url-analytics`

**Table design:**
```
Partition Key: pk (String)   e.g. "LINK#abc123"
Sort Key:      sk (String)   e.g. "CLICK#2024-12-10T10:00:00.000Z#xK9pQr"

Attributes:
  pk          String    "LINK#{code}" — groups all events for a link
  sk          String    "CLICK#{ISO8601}#{6-char random}" — unique per event
  timestamp   String    ISO 8601. Redundant with sk but easier to query.
  ipHash      String    SHA-256(client IP)
  userAgent   String    Raw User-Agent string
  deviceType  String    "mobile" | "tablet" | "desktop" | "bot"
  referrer    String    Referer header value. Empty string = direct traffic.
  country     String    ISO 3166-1 alpha-2. Empty string if header absent.

GSI: code-timestamp-index
  PK:  pk
  SK:  timestamp
  → Enables time-range queries: "all clicks for code X between date A and B"
  Projection: ALL

DynamoDB Settings:
  Billing Mode:   PAY_PER_REQUEST
  Encryption:     SSE with AWS managed key
  PITR:           Enabled
  No TTL (analytics retained indefinitely for prototype)
```

**Why `pk = "LINK#{code}"`?** Using a prefix (`LINK#`) is DynamoDB single-table design convention. It allows the table to be extended to store other entity types (e.g. `USER#id`) in the future without collision, using the same GSI patterns.

**Why random suffix in `sk`?** Timestamps alone are not unique — multiple users can click within the same millisecond. The random suffix guarantees uniqueness without a UUID (which would be harder to sort).

### 5.3 Access Pattern Matrix

| Operation | Table | DynamoDB Operation | Key |
|-----------|-------|-------------------|-----|
| Resolve short code | url-links | GetItem | PK = code |
| Create link | url-links | PutItem (conditional) | PK = code |
| Increment click count | url-links | UpdateItem (ADD) | PK = code |
| Delete link | url-links | DeleteItem | PK = code |
| Record click event | url-analytics | PutItem | PK + SK |
| All clicks for a code | url-analytics | Query | PK = "LINK#{code}" |
| Clicks in time range | url-analytics | Query (GSI) | PK + SK BETWEEN |

---

## 6. Frontend Component Tree

```
App
├── Router
│   ├── Route "/"
│   │   └── HomePage
│   │       ├── ShortenForm
│   │       │   ├── UrlInput          ← controlled input, client-side URL pre-validation
│   │       │   ├── AliasInput        ← optional, shows character count
│   │       │   ├── ExpiryPicker      ← datetime-local input, min = now
│   │       │   └── SubmitButton      ← disabled while loading
│   │       │
│   │       └── ResultCard            ← shown after successful creation
│   │           ├── ShortUrlDisplay   ← short URL text
│   │           ├── CopyButton        ← copies to clipboard, shows ✓ feedback
│   │           ├── TokenDisplay      ← management token with "Save this!" warning
│   │           └── LinkDetails       ← original URL, expiry, created date
│   │
│   └── Route "/analytics/:code"
│       └── AnalyticsPage
│           ├── TokenGate             ← if no token in state, shows token input form
│           │
│           └── Dashboard             ← shown after token validated
│               ├── LinkHeader        ← code, original URL, created/expiry dates
│               ├── SummaryCards
│               │   ├── TotalClicksCard
│               │   └── UniqueVisitorsCard
│               ├── ClicksChart       ← Recharts LineChart, clicks by day
│               ├── ReferrersChart    ← Recharts BarChart, top 10 referrers
│               ├── DevicePieChart    ← Recharts PieChart, device breakdown
│               ├── CountryTable      ← sorted table, top 10 countries
│               └── DeleteButton      ← confirmation dialog → DELETE /api/links/:code
│
└── Shared
    ├── ErrorBoundary                 ← catches render errors, shows fallback UI
    ├── LoadingSpinner
    └── ErrorMessage                  ← displays API error codes as human messages
```

### 6.1 State Management

No global state store (Redux/Zustand) needed for this scope. State is local to components + TanStack Query cache:

| State | Location | How |
|-------|----------|-----|
| Form values | `ShortenForm` | `useState` |
| Created link result | `HomePage` | `useState` (set by mutation callback) |
| Analytics data | `AnalyticsPage` | TanStack Query `useQuery` |
| Management token (session) | `AnalyticsPage` | `useState` (never persisted to localStorage) |
| Loading / error states | Per component | TanStack Query `isLoading`, `isError` |

**Why not localStorage for the management token?** The management token is sensitive. Storing it in localStorage exposes it to XSS. It is kept in React state only (session memory), and the user is prompted to save it externally on creation.

### 6.2 API Client Design

```typescript
// src/api/client.ts
const BASE_URL = import.meta.env.VITE_API_BASE_URL;
const API_KEY  = import.meta.env.VITE_API_KEY;

async function apiFetch<T>(
  path: string,
  options: RequestInit & { managementToken?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-api-key': API_KEY,
  };
  if (options.managementToken) {
    headers['x-management-token'] = options.managementToken;
  }
  const res = await fetch(`${BASE_URL}${path}`, { ...options, headers });
  if (!res.ok) {
    const body = await res.json();
    throw new ApiError(body.error, body.message, res.status);
  }
  return res.json() as Promise<T>;
}
```

All API functions are typed end-to-end against the same interfaces defined in `src/types/`.

---

## 7. Infrastructure Design

### 7.1 CDK Stack Dependency Graph

```
DynamoDbStack
    └── LambdaStack (needs table ARNs for IAM + env vars)
            └── ApiGatewayStack (needs Lambda ARN for integration)
                    └── FrontendStack (needs APIGW URL for CloudFront origin)
```

### 7.2 DynamoDbStack

```typescript
// Two tables created:
// 1. url-links  — PK: code
// 2. url-analytics — PK: pk, SK: sk, with GSI

const linksTable = new dynamodb.Table(this, 'LinksTable', {
  tableName:    'url-links',
  partitionKey: { name: 'code', type: dynamodb.AttributeType.STRING },
  billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
  encryption:   dynamodb.TableEncryption.AWS_MANAGED,
  pointInTimeRecovery: true,
  timeToLiveAttribute: 'expiresAt',
  removalPolicy: cdk.RemovalPolicy.RETAIN,  // never accidentally deleted
});

const analyticsTable = new dynamodb.Table(this, 'AnalyticsTable', {
  tableName:    'url-analytics',
  partitionKey: { name: 'pk', type: dynamodb.AttributeType.STRING },
  sortKey:      { name: 'sk', type: dynamodb.AttributeType.STRING },
  billingMode:  dynamodb.BillingMode.PAY_PER_REQUEST,
  encryption:   dynamodb.TableEncryption.AWS_MANAGED,
  pointInTimeRecovery: true,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
});

analyticsTable.addGlobalSecondaryIndex({
  indexName:    'code-timestamp-index',
  partitionKey: { name: 'pk',        type: dynamodb.AttributeType.STRING },
  sortKey:      { name: 'timestamp', type: dynamodb.AttributeType.STRING },
  projectionType: dynamodb.ProjectionType.ALL,
});
```

### 7.3 LambdaStack

```typescript
const fn = new lambda.Function(this, 'UrlShortenerFn', {
  runtime:      lambda.Runtime.NODEJS_20_X,
  architecture: lambda.Architecture.ARM_64,   // Graviton2
  handler:      'index.handler',
  code:         lambda.Code.fromAsset('../backend/dist'),
  memorySize:   256,
  timeout:      cdk.Duration.seconds(10),
  environment: {
    LINKS_TABLE:     linksTable.tableName,
    ANALYTICS_TABLE: analyticsTable.tableName,
    ALLOWED_ORIGIN:  props.allowedOrigin,
  },
});

// Least-privilege IAM — explicit actions on specific table ARNs only
linksTable.grantReadWriteData(fn);           // GetItem, PutItem, UpdateItem, DeleteItem
analyticsTable.grant(fn,
  'dynamodb:PutItem',
  'dynamodb:Query'
);
```

### 7.4 ApiGatewayStack

```typescript
const api = new apigwv2.HttpApi(this, 'HttpApi', {
  corsPreflight: {
    allowOrigins: [props.allowedOrigin],
    allowMethods: [apigwv2.CorsHttpMethod.GET, apigwv2.CorsHttpMethod.POST,
                   apigwv2.CorsHttpMethod.DELETE, apigwv2.CorsHttpMethod.OPTIONS],
    allowHeaders: ['content-type', 'x-api-key', 'x-management-token'],
  },
  defaultThrottlingBurstLimit:  500,
  defaultThrottlingRateLimit:   100,
});
// Routes added with Lambda integration
// API key enforced via Usage Plan (REST API layer)
```

### 7.5 FrontendStack

```typescript
const bucket = new s3.Bucket(this, 'SpaBucket', {
  blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,  // No public S3 access
  encryption: s3.BucketEncryption.S3_MANAGED,
  removalPolicy: cdk.RemovalPolicy.RETAIN,
});

const oac = new cloudfront.S3OriginAccessControl(this, 'OAC');

const distribution = new cloudfront.Distribution(this, 'Distribution', {
  defaultBehavior: {
    origin: new origins.S3BucketOrigin(bucket, { originAccessControl: oac }),
    viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
    cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
  },
  additionalBehaviors: {
    '/api/*':   { origin: apiOrigin, cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED },
    '/{code}':  { origin: apiOrigin, cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED },
    '/health':  { origin: apiOrigin, cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED },
  },
  errorResponses: [{
    httpStatus: 404,
    responseHttpStatus: 200,
    responsePagePath: '/index.html',   // SPA client-side routing
  }],
  webAclId: waf.webAclArn,
});
```

---

## 8. Security Design

### 8.1 Defence-in-Depth Layers

```
Layer 1: Edge (CloudFront + WAF)
  ├── HTTPS enforced, HTTP redirected
  ├── AWS Managed Rules (OWASP top 10 patterns)
  ├── IP rate-based rule: 20 creates/IP/hr, 200 redirects/IP/min
  ├── Bot Control managed rule group
  └── Geo-blocking (optional, configurable)

Layer 2: API Gateway
  ├── API Key required on write endpoints (x-api-key)
  ├── TLS 1.2+ minimum
  ├── CORS restricted to known CloudFront origin
  └── Throttle: 500 req/s burst limit

Layer 3: Lambda (Application)
  ├── URL scheme validation (http/https only)
  ├── Private IP range blocking
  ├── Alias regex sanitisation
  ├── Management token hash comparison (never raw)
  ├── Reserved word blocklist
  ├── Expiry double-check (belt-and-suspenders vs TTL)
  └── Error responses never leak stack traces or internal details

Layer 4: Data (DynamoDB)
  ├── IAM role — least privilege, specific ARNs, specific actions
  ├── No static credentials (IAM role assumption only)
  ├── SSE with AWS managed key
  ├── PITR enabled (recovery from accidental writes/deletes)
  ├── No raw IPs stored (SHA-256 hashes only)
  └── Management tokens stored as hashes, never plaintext
```

### 8.2 Input Validation Pipeline

Every input passes through a validation pipeline before any DynamoDB operation:

```
Incoming request
    │
    ▼
1. Schema validation     (is the shape correct? types match?)
2. Length validation     (URL ≤ 2048, alias 3–50 chars)
3. Format validation     (regex, ISO 8601 parsing)
4. Semantic validation   (future expiry, valid scheme, not private IP)
5. Business validation   (alias not reserved, alias not taken)
    │
    ▼
Only then: DynamoDB write
```

Validation happens entirely in Lambda before any external call. If validation fails, DynamoDB is never touched — no wasted capacity, no partial writes.

### 8.3 Why This Is Secure

| Claim | Evidence |
|-------|---------|
| No credential leakage | DynamoDB accessed via IAM role; no access keys; no secrets in code or env vars except non-sensitive config |
| No open redirect exploitation | URL scheme + private IP validation; only `http://` and `https://` allowed; localhost/RFC1918 ranges blocked |
| No link hijacking | Management token required for delete/analytics; token stored as SHA-256 hash; raw token never persisted |
| No code enumeration | Random 6-char alphanumeric codes; 56B combinations; no sequential IDs |
| No XSS via dashboard | React escapes all rendered values by default; no `dangerouslySetInnerHTML`; Content-Security-Policy header on CloudFront |
| No CSRF | No cookies; auth via headers (`x-api-key`, `x-management-token`); CORS restricted |
| No DDoS amplification | WAF rate limiting at edge; API GW throttling; redirect path is a single DynamoDB GetItem |
| No data exposure from breach | Raw IPs never stored; management tokens stored as hashes; analytics contain no names/emails |
| No privilege escalation | IAM policy scoped to exact table ARNs and exact actions; Lambda cannot access other AWS services |
| Transport security | HTTPS enforced by CloudFront; TLS 1.2+ minimum; HSTS can be added via CloudFront response headers policy |

### 8.4 Security Headers (CloudFront Response Headers Policy)

```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
X-Content-Type-Options: nosniff
X-Frame-Options: DENY
X-XSS-Protection: 1; mode=block
Referrer-Policy: strict-origin-when-cross-origin
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'
```

---

## 9. Error Handling Design

### 9.1 Error Classification

| Class | HTTP Status | Retry? | Logged? | Example |
|-------|------------|--------|---------|---------|
| Validation error | 400 / 422 | No | No (expected) | Invalid URL scheme |
| Auth error | 401 / 403 | No | Yes (warn) | Wrong management token |
| Not found | 404 | No | No (expected) | Unknown short code |
| Conflict | 409 | Maybe | No | Alias already taken |
| Rate limit | 429 | Yes (backoff) | Yes (warn) | Too many creates |
| Server error | 500 | Yes | Yes (error) | DynamoDB timeout |

### 9.2 Error Response Never Leaks Internals

```typescript
// WRONG — exposes internals:
return c.json({ error: err.message }, 500);
// "Cannot read property 'code' of undefined at LinkRepository.ts:42"

// RIGHT — opaque, traceable:
return c.json({
  error: 'INTERNAL_ERROR',
  message: 'An unexpected error occurred.',
  requestId: c.get('requestId')   // correlates to CloudWatch log
}, 500);
```

### 9.3 Redirect Failure Modes

| Failure | Behaviour | Rationale |
|---------|-----------|-----------|
| DynamoDB GetItem timeout | 500 (not 302) | Better to fail visibly than silently redirect to wrong URL |
| Analytics PutItem fails | 302 still returned | Analytics failure must never break the user experience |
| clickCount UpdateItem fails | 302 still returned | Counter accuracy is best-effort; redirect is not |
| Code not found | 404 JSON | Explicit, debuggable |
| Code expired | 410 JSON | Distinct from 404; tells client the link existed but expired |

---

## 10. Scalability & Performance Design

### 10.1 Redirect Path Latency Budget

The redirect path is the most latency-sensitive operation. Target: p99 < 100ms.

```
Component               Typical    P99      Notes
─────────────────────────────────────────────────────────────
CloudFront routing      ~1ms       ~2ms     Edge PoP
WAF evaluation          ~1ms       ~3ms     Managed rules
API Gateway             ~1ms       ~5ms     HTTP API (not REST)
Lambda cold start       0ms*       ~200ms   *warm; arm64 reduces cold start
Lambda warm execution   ~1ms       ~5ms     
DynamoDB GetItem        ~2ms       ~10ms    Single-region, same-AZ
Analytics writes        ~5ms       ~15ms    Parallel; capped at 1000 ms (cold: ~300ms)
─────────────────────────────────────────────────────────────
Total (warm)            ~6ms       ~25ms    Well within budget
Total (cold start)      ~200ms     ~240ms   Acceptable; provisioned concurrency optional
```

### 10.2 DynamoDB Capacity Planning

Both tables use PAY_PER_REQUEST (on-demand). No capacity planning needed for the prototype. At scale:

- `url-links` GetItem: ~1 RCU per redirect. At 1,000 redirects/sec = 1,000 RCU/sec = ~$1.46/hr.
- `url-analytics` PutItem: 1 WCU per click. Same rate = ~$0.73/hr.
- Both are well within DynamoDB's default limits (40,000 RCU/WCU per table).

### 10.3 Lambda Concurrency

- Default concurrency limit: 1,000 (account-wide).
- Each redirect invocation completes in <30ms, meaning one Lambda instance handles ~33 req/sec.
- At 1,000 req/sec: ~30 concurrent Lambda instances. Well within limits.
- Provisioned concurrency (10 instances) can eliminate cold starts entirely for <$10/month if needed.

### 10.4 Short Code Collision Probability

With 6 alphanumeric characters: 62^6 = ~56.8 billion combinations.

Using the birthday problem approximation: at 1 million stored links, collision probability on any single generation attempt ≈ 1,000,000 / 56,800,000,000 ≈ 0.00176%. With 3 retries, the probability of all 3 colliding ≈ (0.0000176)^3 ≈ effectively zero at prototype scale.

---

*This design document is authoritative for implementation. Any deviation from this design during implementation must be documented with rationale in `ASSUMPTIONS.md`. The engineer owns all outputs; this document was produced with AI assistance as a productivity accelerator.*
