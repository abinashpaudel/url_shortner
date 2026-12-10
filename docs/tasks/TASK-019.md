# TASK-019: Write Security-Focused Unit Test Suite

**Scenario**: Ambiguous — "Make the links more secure"  
**Depends On**: TASK-016, TASK-017, TASK-018  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Consolidate all security-critical unit tests into a dedicated security test suite. While individual tasks (TASK-016, TASK-017, TASK-018) each have their own tests, this task creates a comprehensive, documented security test file that:

1. Serves as a single traceable artifact for the security scenario
2. Covers cross-cutting security invariants (e.g. "no raw IP ever returned from any endpoint")
3. Documents the threat being tested in each test case
4. Can be run in CI as a separate `npm run test:security` script

**File**: `backend/src/__tests__/security/security.test.ts`

This file imports from the actual modules and runs focused tests on security properties, not happy-path behaviour (those are in the individual handler/service tests).

---

## Acceptance Criteria

- [ ] File exists at `backend/src/__tests__/security/security.test.ts`
- [ ] `npm run test:security` runs only this file
- [ ] Every test case has a comment citing the threat ID from `THREAT_MODEL.md` (e.g. `// TM-002`)
- [ ] All tests pass
- [ ] No `any` types
- [ ] File has ≥ 30 test cases

---

## Unit Tests to Write

**File**: `backend/src/__tests__/security/security.test.ts`

```
// ===========================================================
// SECURITY TEST SUITE
// References: THREAT_MODEL.md
// ===========================================================

Describe: Input Validation — URL Scheme Injection [TM-002]
  ✓ [TM-002] rejects javascript: scheme
  ✓ [TM-002] rejects JAVASCRIPT: scheme (case variation)
  ✓ [TM-002] rejects data: scheme
  ✓ [TM-002] rejects file: scheme
  ✓ [TM-002] rejects vbscript: scheme
  ✓ [TM-002] rejects ftp: scheme
  ✓ [TM-002] accepts https: scheme
  ✓ [TM-002] accepts http: scheme

Describe: Input Validation — SSRF / Private IP [TM-005, TM-006]
  ✓ [TM-005] rejects AWS IMDS endpoint 169.254.169.254
  ✓ [TM-005] rejects full IMDS metadata URL
  ✓ [TM-006] rejects 127.0.0.1 (loopback)
  ✓ [TM-006] rejects 10.0.0.1 (RFC1918)
  ✓ [TM-006] rejects 172.16.0.1 (RFC1918)
  ✓ [TM-006] rejects 192.168.1.1 (RFC1918)
  ✓ [TM-006] rejects 0.0.0.0
  ✓ [TM-006] rejects localhost hostname
  ✓ [TM-006] accepts public IP 8.8.8.8

Describe: Alias Injection [TM-007]
  ✓ [TM-007] rejects path traversal ../admin
  ✓ [TM-007] rejects null byte injection
  ✓ [TM-007] rejects XSS in alias <script>
  ✓ [TM-007] rejects SQL-like characters ' OR 1=1
  ✓ [TM-007] rejects URL-encoded slash %2F

Describe: Reserved Alias Blocklist [TM-007]
  ✓ [TM-007] blocks all entries in RESERVED_ALIASES list
  ✓ [TM-007] blocks reserved words case-insensitively

Describe: Management Token Security [TM-004]
  ✓ [TM-004] generated token matches UUID v4 format
  ✓ [TM-004] token is 36 characters with correct structure
  ✓ [TM-004] stored value is SHA-256 hash (64 hex chars), not raw token
  ✓ [TM-004] verifyToken returns true for correct token
  ✓ [TM-004] verifyToken returns false for wrong token
  ✓ [TM-004] verifyToken returns false for empty string
  ✓ [TM-004] verifyToken uses timingSafeEqual (not ===)

Describe: Error Response Sanitisation [I3]
  ✓ [I3] 500 response does not include stack trace
  ✓ [I3] 500 response does not include internal file paths
  ✓ [I3] 500 response body is { error, message, requestId } only
  ✓ [I3] DynamoDB error message never reaches HTTP response

Describe: IP Hashing — No PII Storage [TM-008]
  ✓ [TM-008] hashIp returns 64-char hex string
  ✓ [TM-008] hashIp is deterministic for same IP
  ✓ [TM-008] hashIp returns different values for different IPs
  ✓ [TM-008] raw IP cannot be recovered from hash (one-way property: hash("1.2.3.4") !== "1.2.3.4")
```
