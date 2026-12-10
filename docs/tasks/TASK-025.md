# TASK-025: Scaffold React Frontend (Vite + TypeScript + Tailwind)

**Scenario**: Frontend  
**Depends On**: —  
**Estimated Effort**: 1.5 hours  
**Status**: ✅ Complete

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

## Implementation Notes

- **Current library versions instead of the ones named above:** React 19 (not 18), React Router 8, TanStack Query 5, Recharts 3, Tailwind CSS 4 (configured through its Vite plugin, so there is no PostCSS config). React 18 is no longer the current release.
- **Linting uses `oxlint`,** which the current Vite template ships, instead of ESLint.
- **`strict: true` was added** to `tsconfig.app.json`; the template does not enable it.
- **Local development proxies `/api` to the deployed API** (`VITE_DEV_API_TARGET`), so the browser sees one origin and needs no CORS. In production the SPA and API share the CloudFront domain.
- `/index.html` is also routed to the home page, because CloudFront serves the root through its default root object.

## Acceptance Criteria

- [x] `frontend/` directory exists with its own `package.json`
- [x] `npm run dev` starts Vite dev server on port 5173
- [x] `npm run build` produces `frontend/dist/` without errors
- [x] `npm run lint` passes with zero errors
- [x] React Router configured with `/` and `/analytics/:code` routes
- [x] TanStack Query `QueryClientProvider` wraps the app
- [x] TailwindCSS working (a Tailwind class applies visible styling)
- [x] `ErrorBoundary` component wraps the route tree
- [x] `.env.example` documents required environment variables
- [x] TypeScript strict mode enabled
- [x] No `any` types in scaffolded files

---

## Unit Tests to Write

No unit tests for scaffolding. Framework configuration verified by build passing (`npm run build` exits 0).
