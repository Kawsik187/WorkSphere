# WorkSphere — Performance Report

**Audit Date:** 2026-12-16  
**Test Hardware / Environment:** Windows 11 local workstation, Node.js v24.12.0, MongoDB 8.3.2 (single-node local replica set `rs0` on `127.0.0.1:27081`), single-process Express 5.3.0, Redis disabled.

## 1. Frontend Build & Rendering Measurements

- **Production Bundle (`npm run build` via Vite 8.4.3):**
  - `dist/assets/react-vendor-MxM-MklB.js`: `523.73 kB` (`161.44 kB` gzip) — triggers Vite's `>500 kB` chunk warning.
  - `dist/assets/charts-CBj_I5RC.js`: `479.67 kB` (`135.39 kB` gzip).
  - `dist/assets/Workspace-Bf3TeOoN.js`: `210.01 kB` (`57.28 kB` gzip).
  - `dist/assets/motion-INFjy7Ey.js`: `149.00 kB` (`51.92 kB` gzip).
  - `dist/assets/index-BMliEAoI.js`: `123.02 kB` (`36.07 kB` gzip).
  - Route-level lazy loading (`React.lazy`) is implemented in `client/src/App.jsx` for `Auth`, `Workspace`, `Account`, and `Admin`.
- **Dashboard Navigation Timing (Playwright Chrome, `e2e/analytics.spec.js`):**
  - Measured `Dashboard navigation to metrics and donut in ms 1246` (~1.25 s, within the `< 2 s` target).

## 2. Controlled Backend Load Test Results

**Dataset:** 10 synthetic workspaces, 10 users, 10 projects, 2,000 tasks (200 tasks/workspace), 5-second stages, mixed endpoints (`/api/v1/ready`, `/dashboard`, `/tasks`, `/search?q=Task`), 25 ms client think time.

| Concurrency (VUs) | Total Req | HTTP 200 | HTTP 429 (Throttle) | 5xx Errors | RPS | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) | Process RSS / Heap |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 10 | 680 | 680 | 0 | 0 | 134.3 | 46.76 | 47.56 | **83.60** | 185.55 | 311 MB / 83 MB |
| 25 | 745 | 745 | 0 | 0 | 145.4 | 136.76 | 153.67 | **207.51** | 271.58 | 356 MB / 98 MB |
| 50 | 907 | 866 | 41 | 0 | 176.9 | 240.11 | 281.85 | **359.80** | 385.33 | 388 MB / 145 MB |

- **Target Comparison (`p95 < 300 ms`, `error rate < 1%`):**
  - **10 VUs & 25 VUs:** Met both targets (`p95 = 83.60 ms` and `207.51 ms`, `0%` errors).
  - **50 VUs:** Exceeded `300 ms` p95 (`359.80 ms`) on a single local Node+MongoDB process, and 41 requests hit the `180 req/min` per-user rate limit (`429`). Zero `5xx` errors occurred.

## 3. Identified Bottlenecks & Notes

- **Client Task Pagination:** `tasks.listTasks` returns 500-row cursor pages and `client/src/features/tasks/` filters/sorts in memory without list virtualization (`TASKS.md:41`).
- **Admin Plan Filter (`WS-003`):** `GET /api/v1/admin/tenants?plan=...` loads all `Subscription` records into memory (`server/src/routes/admin.js:100-105`).
- **Lighthouse / Field INP / CLS:** Not measured via Lighthouse CLI in this run; LCP/CLS/INP field metrics remain `NOT TESTED`.
