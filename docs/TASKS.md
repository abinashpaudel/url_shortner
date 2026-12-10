# URL Shortener — Task Decomposition

**Version**: 1.0  
**Status**: Active  
**Last Updated**: 2024-12  

This file is the master index of all implementation tasks. Each task has its own file in `docs/tasks/`.  
Tasks are ordered by dependency. Do not start a task until all its dependencies are marked complete.

---

## Status Legend

| Symbol | Meaning |
|--------|---------|
| ⬜ | Not started |
| 🔄 | In progress |
| ✅ | Complete |
| 🚫 | Blocked |
| ⏭️ | Skipped by engineer decision |

---

## Scenario A — Greenfield: Core URL Shortener

> Build the URL creation, storage, and redirect flow from scratch.

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 1 | Scaffold backend project (Hono + Lambda adapter) | [TASK-001](tasks/TASK-001.md) | — | ✅ |
| 2 | Implement URL validation service | [TASK-002](tasks/TASK-002.md) | TASK-001 | ✅ |
| 3 | Implement short code generator | [TASK-003](tasks/TASK-003.md) | TASK-001 | ✅ |
| 4 | Implement management token generator | [TASK-004](tasks/TASK-004.md) | TASK-001 | ✅ |
| 5 | Implement DynamoDB LinkRepository | [TASK-005](tasks/TASK-005.md) | TASK-001 | ✅ |
| 6 | Implement LinkService (create + resolve + delete) | [TASK-006](tasks/TASK-006.md) | TASK-002, TASK-003, TASK-004, TASK-005 | ✅ |
| 7 | Implement POST /api/links handler | [TASK-007](tasks/TASK-007.md) | TASK-006 | ✅ |
| 8 | Implement GET /{code} redirect handler | [TASK-008](tasks/TASK-008.md) | TASK-006 | ✅ |
| 9 | Implement DELETE /api/links/{code} handler | [TASK-009](tasks/TASK-009.md) | TASK-006 | ✅ |
| 10 | Implement GET /health handler | [TASK-010](tasks/TASK-010.md) | TASK-001 | ✅ |
| 11 | Add request middleware (requestId, logger, errorHandler) | [TASK-011](tasks/TASK-011.md) | TASK-001 | ✅ |

---

## Scenario B — Brownfield: Analytics Layer

> Add per-click analytics to the existing redirect flow without breaking it.

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 12 | Implement DynamoDB AnalyticsRepository | [TASK-012](tasks/TASK-012.md) | TASK-001 | ✅ |
| 13 | Implement AnalyticsService (record + aggregate) | [TASK-013](tasks/TASK-013.md) | TASK-012 | ✅ |
| 14 | Integrate analytics recording into redirect handler | [TASK-014](tasks/TASK-014.md) | TASK-008, TASK-013 | ✅ |
| 15 | Implement GET /api/links/{code}/analytics handler | [TASK-015](tasks/TASK-015.md) | TASK-013 | ✅ |

---

## Scenario C — Ambiguous: Security Hardening

> Normalize and implement "make links more secure."

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 16 | Harden URL validation (private IPs, scheme allowlist) | [TASK-016](tasks/TASK-016.md) | TASK-002 | ✅ |
| 17 | Implement management token hash storage and verification | [TASK-017](tasks/TASK-017.md) | TASK-004, TASK-005 | ✅ |
| 18 | Implement reserved alias blocklist | [TASK-018](tasks/TASK-018.md) | TASK-003 | ✅ |
| 19 | Write security-focused unit test suite | [TASK-019](tasks/TASK-019.md) | TASK-016, TASK-017, TASK-018 | ✅ |

---

## Infrastructure

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 20 | CDK: DynamoDB stack (both tables, GSI, TTL) | [TASK-020](tasks/TASK-020.md) | — | ✅ |
| 21 | CDK: Lambda stack (function, IAM role, env vars) | [TASK-021](tasks/TASK-021.md) | TASK-020 | ✅ |
| 22 | CDK: API Gateway stack (routes, CORS, throttle, API key) | [TASK-022](tasks/TASK-022.md) | TASK-021 | ✅ |
| 23 | CDK: WAF stack (managed rules, rate rules) | [TASK-023](tasks/TASK-023.md) | TASK-022 | ⏭️ Skipped (DI3) |
| 24 | CDK: Frontend stack (S3 + CloudFront + OAC) | [TASK-024](tasks/TASK-024.md) | TASK-022 | ✅ |

---

## Frontend

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 25 | Scaffold React frontend (Vite + TypeScript + Tailwind) | [TASK-025](tasks/TASK-025.md) | — | ✅ |
| 26 | Implement typed API client | [TASK-026](tasks/TASK-026.md) | TASK-025 | ✅ |
| 27 | Implement ShortenForm and ResultCard (Home page) | [TASK-027](tasks/TASK-027.md) | TASK-026 | ✅ |
| 28 | Implement Analytics Dashboard page | [TASK-028](tasks/TASK-028.md) | TASK-026 | ✅ |

---

## Integration Tests

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 29 | Integration Test: Create and resolve a short link | [TASK-029](tasks/TASK-029.md) | TASK-007, TASK-008 | ⏭️ Skipped (DI4) |
| 30 | Integration Test: Link expiry enforcement | [TASK-030](tasks/TASK-030.md) | TASK-007, TASK-008 | ⏭️ Skipped (DI4) |
| 31 | Integration Test: Analytics recording and aggregation | [TASK-031](tasks/TASK-031.md) | TASK-014, TASK-015 | ⏭️ Skipped (DI4) |
| 32 | Integration Test: Management token — delete and analytics auth | [TASK-032](tasks/TASK-032.md) | TASK-009, TASK-015, TASK-017 | ⏭️ Skipped (DI4) |
| 33 | Integration Test: URL validation and security rules | [TASK-033](tasks/TASK-033.md) | TASK-016 | ⏭️ Skipped (DI4) |
| 34 | Integration Test: Rate limiting behaviour | [TASK-034](tasks/TASK-034.md) | TASK-022, TASK-023 | ⏭️ Skipped (DI4) |

---

## Final Documentation

| # | Task | File | Depends On | Status |
|---|------|------|-----------|--------|
| 35 | Write Final Engineering Summary | [TASK-035](tasks/TASK-035.md) | All above | ✅ |

---

## Dependency Graph (Visual)

```
TASK-001 (scaffold)
  ├── TASK-002 (URL validation)
  │     └── TASK-016 (harden validation) ──► TASK-019 (security tests)
  ├── TASK-003 (code generator)
  │     └── TASK-018 (reserved blocklist) ──► TASK-019
  ├── TASK-004 (token generator)
  │     └── TASK-017 (token hashing) ──────► TASK-019
  ├── TASK-005 (LinkRepository)
  │     └── TASK-006 (LinkService)
  │           ├── TASK-007 (POST /api/links) ──► TASK-029, TASK-033
  │           ├── TASK-008 (GET /{code}) ──────► TASK-029, TASK-030
  │           └── TASK-009 (DELETE) ──────────► TASK-032
  ├── TASK-010 (health)
  ├── TASK-011 (middleware)
  └── TASK-012 (AnalyticsRepository)
        └── TASK-013 (AnalyticsService)
              ├── TASK-014 (analytics in redirect) ──► TASK-031
              └── TASK-015 (GET analytics) ──────────► TASK-031, TASK-032

TASK-020 (CDK DynamoDB)
  └── TASK-021 (CDK Lambda)
        └── TASK-022 (CDK APIGW) ──► TASK-034
              ├── TASK-023 (CDK WAF) ──► TASK-034
              └── TASK-024 (CDK Frontend)

TASK-025 (React scaffold)
  └── TASK-026 (API client)
        ├── TASK-027 (Home page)
        └── TASK-028 (Analytics page)

All complete ──► TASK-035 (Final Summary)
```

---

*Each task file contains: Title, Description, Acceptance Criteria, and Unit Tests to write (where applicable). Integration test tasks each contain their own test plan.*
