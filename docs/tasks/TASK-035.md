# TASK-035: Write Final Engineering Summary

**Type**: Documentation  
**Scenario**: All  
**Depends On**: All previous tasks  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Produce the Final Engineering Summary document — a concise, executive-level artifact that captures the complete engineering outcome of this project. This document is the primary deliverable for the AI-Assisted Software Engineering assignment evaluation.

It must be honest about what was built, what was deferred, what trade-offs were made, and how AI assistance was used throughout.

**File**: `docs/ENGINEERING_SUMMARY.md`

---

## Document Structure

### 1. Project Overview
- What was built (one paragraph)
- Deployment target and runtime environment
- Link to live prototype URL (once deployed)

### 2. Architecture Decisions
- Final architecture diagram (reference or inline)
- Key decisions made and their rationale
- Decisions that changed from the original spec (and why)

### 3. Scenario Deliverables

For each of the three scenarios, document:

**Scenario A — Greenfield (Core URL Shortener)**
- Tasks completed: T1–T9
- Key engineering decisions
- Acceptance criteria met
- Test coverage

**Scenario B — Brownfield (Analytics)**
- Tasks completed: T10–T15
- Impact analysis: what changed in existing code
- How analytics was added without breaking redirect path
- Latency measurements before/after

**Scenario C — Ambiguous ("Make links more secure")**
- Ambiguity analysis: how the vague requirement was decomposed
- Security decisions made
- Threat IDs addressed (from THREAT_MODEL.md)
- Rejected interpretations with rationale

### 4. AI Assistance Log

Document how AI (Kiro/Claude) was used at each stage:

| Stage | AI Role | Human Role | Output |
|-------|---------|-----------|--------|
| Specification | Generated draft | Reviewed, corrected, approved | SPECIFICATION.md |
| Design | Generated detail | Validated against requirements | DESIGN.md |
| Threat Model | Generated STRIDE analysis | Reviewed threats, accepted risks | THREAT_MODEL.md |
| Task decomposition | Generated task files | Reviewed sequencing, priorities | TASKS.md + task files |
| Implementation | Generated code | Reviewed, tested, corrected | Source code |
| Tests | Generated test cases | Validated coverage, added edge cases | Test files |

**AI-generated vs. human-edited**: For each major file, record whether it was AI-generated, AI-generated + human-edited, or human-written.

**Rejected AI outputs**: Document any AI suggestions that were rejected and why (demonstrates engineering judgment).

### 5. Artifacts

Complete list of all deliverables with file paths:

| Artifact | Path | Description |
|---------|------|-------------|
| Specification | `docs/SPECIFICATION.md` | Full engineering spec |
| Assumptions | `docs/ASSUMPTIONS.md` | All design decisions |
| Design | `docs/DESIGN.md` | Detailed system design |
| Threat Model | `docs/THREAT_MODEL.md` | STRIDE threat analysis |
| Task Decomposition | `docs/TASKS.md` + `docs/tasks/` | 35 task files |
| Backend source | `backend/src/` | Lambda + Hono application |
| Infrastructure | `infra/` | AWS CDK stacks |
| Frontend | `frontend/src/` | React SPA |
| Unit tests | `backend/src/__tests__/` | Jest test suites |
| Integration tests | `backend/src/__tests__/integration/` | DynamoDB local tests |
| Security tests | `backend/src/__tests__/security/` | STRIDE-mapped test suite |

### 6. Risks, Trade-offs, and Limitations

For each accepted residual risk (from THREAT_MODEL.md), document:
- Risk description
- Why it was accepted (not mitigated)
- What would be needed to fully mitigate it

Known limitations of the prototype:
- No user accounts (management token is the ownership model)
- Analytics aggregated at query time (not pre-computed — will degrade at high volume)
- No URL scanning for phishing/malware content
- WAF rate limits are configurable but not dynamically adaptive
- No link preview before redirect

### 7. Assumptions

Reference `docs/ASSUMPTIONS.md` and highlight the most consequential assumptions:
- 302 vs 301 redirect choice (analytics vs. SEO/performance)
- Anonymous ownership model (management token vs. user accounts)
- Synchronous analytics write (latency vs. consistency trade-off)
- Single Lambda function (simplicity vs. separation of concerns)

### 8. Setup Instructions

```bash
# Prerequisites
node >= 20
npm >= 10
docker (for DynamoDB local)
AWS CLI configured with appropriate credentials
AWS CDK CLI: npm install -g aws-cdk

# 1. Clone and install
git clone https://github.com/abinashpaudel/url_shortner
cd url_shortner

# 2. Backend
cd backend && npm install
npm run build
npm run test          # unit tests
npm run test:security # security test suite

# 3. Integration tests (requires Docker)
docker run -d -p 8000:8000 amazon/dynamodb-local
npm run test:integration

# 4. Infrastructure (requires AWS credentials)
cd ../infra && npm install
cdk bootstrap
cdk deploy --all

# 5. Frontend
cd ../frontend && npm install
cp .env.example .env  # fill in VITE_API_BASE_URL and VITE_API_KEY
npm run dev           # local dev
npm run build         # production build
```

---

## Acceptance Criteria

- [ ] Document covers all 8 sections above
- [ ] AI assistance log is honest and specific (not generic)
- [ ] At least one rejected AI output is documented with rationale
- [ ] Setup instructions are tested (someone following them can run the prototype)
- [ ] All artifacts listed with correct file paths
- [ ] Risks section references THREAT_MODEL.md threat IDs
- [ ] Document is ≤ 10 pages equivalent (concise, not padded)

---

## Unit Tests to Write

No unit tests — this is a documentation task. Acceptance is by human review.
