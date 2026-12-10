# TASK-025: Scaffold React Frontend (Vite + TypeScript + Tailwind)

**Scenario**: Frontend  
**Depends On**: —  
**Estimated Effort**: 1.5 hours  
**Status**: ⬜ Not Started

---

## Description

Scaffold the React frontend application in a `frontend/` directory. This is the foundation for the UI — the Home page (shorten form) and Analytics dashboard.

**Directory**: `frontend/`

**Stack:**
- React 18
- TypeScript (strict mode)
- Vite (build tool + dev server)
- TailwindCSS (styling)
- React Router v6 (client-side routing)
- TanStack Query v5 (data fetching + caching)
- Recharts (charts for analytics dashboard)

**Commands:**
- `npm run dev` — Vite dev server on port 5173
- `npm run build` — production build to `frontend/dist/`
- `npm run preview` — preview production build locally
- `npm run lint` — ESLint

**Environment variables** (`.env.example`):
```
VITE_API_BASE_URL=https://your-cloudfront-domain
VITE_API_KEY=your-api-key
```

**What to create:**
- Vite project with React + TypeScript template
- TailwindCSS configured via PostCSS
- React Router `<BrowserRouter>` wrapping the app
- TanStack Query `<QueryClientProvider>` wrapping the app
- Two placeholder pages: `HomePage` and `AnalyticsPage` (empty shells, content in TASK-027/028)
- Shared components: `ErrorBoundary`, `LoadingSpinner`, `ErrorMessage`
- Route structure: `/` → `HomePage`, `/analytics/:code` → `AnalyticsPage`
- Types directory matching API contract (`src/types/link.ts`, `src/types/analytics.ts`)

---

## Acceptance Criteria

- [ ] `frontend/` directory exists with its own `package.json`
- [ ] `npm run dev` starts Vite dev server on port 5173
- [ ] `npm run build` produces `frontend/dist/` without errors
- [ ] `npm run lint` passes with zero errors
- [ ] React Router configured with `/` and `/analytics/:code` routes
- [ ] TanStack Query `QueryClientProvider` wraps the app
- [ ] TailwindCSS working (a Tailwind class applies visible styling)
- [ ] `ErrorBoundary` component wraps the route tree
- [ ] `.env.example` documents required environment variables
- [ ] TypeScript strict mode enabled
- [ ] No `any` types in scaffolded files

---

## Unit Tests to Write

No unit tests for scaffolding. Framework configuration verified by build passing (`npm run build` exits 0).
