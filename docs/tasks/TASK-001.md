# TASK-001: Scaffold Backend Project (Hono + Lambda Adapter)

**Scenario**: Greenfield  
**Depends On**: —  
**Estimated Effort**: 2 hours  
**Status**: ⬜ Not Started

---

## Description

Set up the backend Lambda function project from scratch. This is the foundation every other backend task builds on. The project must be a TypeScript Node.js application using the Hono web framework, bundled for AWS Lambda deployment, and runnable locally for development.

**What to create:**
- Separate `backend/` directory (sibling to the existing root `src/`)
- TypeScript + Hono application with a Lambda adapter
- Local development server (`npm run dev`) that mirrors Lambda behaviour
- Build pipeline that produces a Lambda-deployable bundle (`dist/index.js`)
- ESLint + Prettier configured
- Jest configured for unit tests (no tests written yet — just the setup)
- Directory structure matching the design in `DESIGN.md` (routes, handlers, services, repositories, middleware, utils, types)

**Key packages:**
- `hono` — web framework
- `@hono/node-server` — local dev server
- `hono/aws-lambda` — Lambda adapter (handle function)
- `@aws-sdk/client-dynamodb` + `@aws-sdk/lib-dynamodb` — DynamoDB client
- `typescript`, `esbuild` — build tooling
- `jest`, `ts-jest` — test runner
- `eslint`, `prettier` — code quality

---

## Acceptance Criteria

- [ ] `backend/` directory exists with its own `package.json`
- [ ] `npm run dev` starts a local HTTP server on port 3000 that responds to requests
- [ ] `npm run build` produces `backend/dist/index.js` as a single bundled file via esbuild
- [ ] `npm run test` runs Jest with zero errors (even with no test files yet)
- [ ] `npm run lint` runs ESLint with zero errors on the scaffolded files
- [ ] `GET /health` returns `{ "status": "ok" }` (placeholder handler)
- [ ] Project structure matches `DESIGN.md` section 2.2 (all directories created, with `.gitkeep` or placeholder files)
- [ ] `tsconfig.json` has `strict: true`, `target: ES2020`, `module: CommonJS`
- [ ] No `any` types in scaffolded files
- [ ] `.env.example` file documents required environment variables: `LINKS_TABLE`, `ANALYTICS_TABLE`, `ALLOWED_ORIGIN`, `PORT`

---

## Unit Tests to Write

No unit tests for this task — it is scaffolding only. Jest configuration is validated by the `npm run test` acceptance criterion (exits 0 with no test files).

The first unit tests are written in TASK-002.

---

## Directory Structure to Create

```
backend/
├── src/
│   ├── index.ts                  # Lambda handler entry + Hono app init
│   ├── routes/
│   │   ├── links.ts
│   │   ├── redirect.ts
│   │   ├── analytics.ts
│   │   └── health.ts
│   ├── handlers/
│   │   ├── createLink.ts
│   │   ├── redirectLink.ts
│   │   ├── getAnalytics.ts
│   │   └── deleteLink.ts
│   ├── services/
│   │   ├── LinkService.ts
│   │   ├── AnalyticsService.ts
│   │   └── ValidationService.ts
│   ├── repositories/
│   │   ├── LinkRepository.ts
│   │   └── AnalyticsRepository.ts
│   ├── middleware/
│   │   ├── requestId.ts
│   │   ├── logger.ts
│   │   └── errorHandler.ts
│   ├── utils/
│   │   ├── codeGenerator.ts
│   │   ├── hashIp.ts
│   │   ├── parseDevice.ts
│   │   └── tokenGenerator.ts
│   └── types/
│       ├── link.ts
│       └── analytics.ts
├── package.json
├── tsconfig.json
├── jest.config.ts
├── .eslintrc.json
├── .prettierrc
├── .env.example
└── esbuild.config.ts
```
