# Implementation plan

## Phase 1 · Project foundation

- [x] Initialize Git, npm workspaces, pinned packages and lockfile, Vite proxy, React Router and Express.
- [x] Initialize MongoDB replica set, Mongoose models and indexes. Check readiness before serving traffic.
- [x] Build responsive landing page with an interactive sample board, feature roadmap, pricing and FAQ.
- [x] Establish typography, colors, responsive components, keyboard focus, reduced motion, theme and account contexts.
- [x] Implement sign-up, login, email confirmation and resend, recovery, password change, logout and protected account layout.
- [x] Rotate signed refresh cookies, detect reuse, list and revoke sessions, validate origins and record authentication events.
- [x] Provide a local email outbox and optional local-only demo user. Run seed twice and confirm login.
- [x] Verify React inputs, API flows against MongoDB, production build, lint and desktop/mobile browser interactions.
- [x] Document setup, API contract, architecture, limitations and screenshots.

Verified 14 December 2026 on Windows with Node 24.12.0, MongoDB 8.3.2 and Chrome. ESLint and Vite build passed. Vitest passed 12 tests across 3 files. V8 coverage of server/src, excluding server.js, was 88.42% statements, 90.54% lines, 81.25% functions and 75% branches. Playwright passed 2 journeys. No external SMTP delivery, public deployment or accessibility certification was tested.

## Phase 2 · Workspaces, memberships and access control

- [x] Gate tenant operations on authentication, active membership and centralized permissions.
- [x] Verify isolation against MongoDB before adding project access.
- [x] Add invitation and membership lifecycle, safe transfers and project visibility.
- [x] Build onboarding, workspace switching and role-aware pages.
- [x] Run regression and browser tests and document the guarantees.

Verified 14 December 2026. ESLint, production build, 23 Vitest tests and 3 Playwright journeys passed. The 11 tenant tests include concurrent member and project quota enforcement, cross-tenant reads and mutations, private project access, role isolation, invitation expiry and replay, suspension, last-owner protection and transfer. Backend V8 coverage excluding server.js was 92.84% statements, 80.61% branches, 95.91% functions and 95.17% lines.

The Chrome journey used two browser contexts for owner and employee, reloaded onboarding, created and switched between organizations, verified starter tasks, joined by email, changed a role and confirmed removal. Ran the seed twice and checked Hari's distinct roles via the API against the existing local database. SMTP, external deployment, Socket.IO, Redis, exports and attachment isolation were outside this verification.

## Phase 3 · Project management and collaboration

- [x] Project lifecycle, task graph, assignment, version checks and persistent ordering.
- [x] Comments, mentions, activity, protected attachments, search and calendar.
- [x] Role-aware project views, task drawer, Kanban and employee pages.
- [x] Live synchronization, isolation and browser regression tests.
- [x] Review desktop and mobile, document results and limitations.

Verified 15 December 2026 with the existing development replica set and isolated test databases. ESLint and production Vite build passed. Vitest passed 33 tests across five files. Backend V8 coverage excluding server.js measured 92.63% statements, 83.78% branches, 94.11% functions and 95.49% lines. Four Playwright journeys passed in Chrome, including previous account and tenancy flows.

The delivery journey created a project, milestone and six assigned tasks. It verified cross-column and same-column dragging with reloads, keyboard reordering, live employee status updates, stale draft protection, mentions, file transfer, search and calendar resizing. The API tests cover access restrictions, cross-tenant and private data, file signature and quota rejection, revoked socket membership, optimistic concurrency, cycle prevention, progress, ordering and archive restoration. Ran the seed twice and verified eight tasks and all five statuses in each demo organization.

Development uses a single Socket.IO server and private local storage. File signatures do not replace malware scanning. No cloud deployment, distributed coordination or large-workspace load test was run. Task queries use 500-row cursor batches, the calendar returns at most 5,000 tasks in a 62-day interval, project activity shows 100 recent entries, and discussions show 200 recent comments. Extend pagination and virtualization before large-scale deployment.

## Phase 4 · Dashboards and analytics

- [x] Aggregate authorized task, project, effort, activity and deadline data with local date windows.
- [x] Verify role restrictions, private projects, exports and totals against MongoDB.
- [x] Build role-specific dashboards, analytics, charts, activity and calendar filters.
- [x] Verify browser interactions, responsiveness, live updates and regressions. Document results.

Verified 15 December 2026 on the local MongoDB replica set. ESLint and the production build passed. Vitest passed 39 tests across six files. Backend V8 coverage excluding server.js measured 93.54% statements, 85.23% branches, 94.94% functions and 96.09% lines. All five Chrome journeys passed.

The analytics tests checked a 23-hour local day, reassignment, access changes, archived projects, tenant isolation, activity pagination and audited CSV downloads. Chrome verified that an employee completing a task on mobile updated the owner's dashboard, then checked report filters, downloaded totals, empty results and calendar navigation.

Reports reflect current assignments and status. Project risk uses stored assessments. Automated scoring remains in Phase 5. Large-workspace performance and public deployment remain unverified.

## Phase 5 · Intelligent features

- [x] Inspect repository, tenant boundaries, permissions and existing components.
- [x] Implement shared capacity calculations, workload API and dashboard.
- [x] Rank eligible project members and preview manual assignments.
- [x] Score delivery risk and expose factors and actions in the Risk Center.
- [x] Deliver scoped notifications, preferences, quiet hours and digest generation.
- [x] Validate and execute automation rules with history and a visual builder.
- [x] Run regression, isolation and browser checks and document limitations.

Verified 15 December 2026 with the local MongoDB replica set. Vitest passed 55 tests across eight files. Backend V8 coverage excluding server.js measured 92.70% statements, 86.36% branches, 94.49% functions and 95.44% lines.

The new tests cover 45/35/20 matching, overlapping dates, insufficient capacity, missing estimates, risk weights and boundaries, project visibility, suspended memberships, read permissions, quiet hours, digest deduplication, job startup and scheduled reassessment. Automation tests exercise all five triggers, plan limits, rule ownership, failed actions, disabled rules and replay protection.

ESLint, the production build, git diff --check and all six Chrome journeys passed. The new journey used a Pro fixture to create and execute a label rule, preview and confirm assignment, inspect overload, filter by department and period, review project risk, open a mobile notification, save preferences and verify employee access restrictions. The delivery regression now checks that the weekly calendar request succeeds and the manager receives no failed tenant responses.

Operational limits remain. Digest tests mock the mail transport. External SMTP delivery, distributed workers, large-workspace performance and formal accessibility certification are unverified. The worker runs inside the API process. The risk collection retains the latest assessment per project. Free workspaces have zero automation slots under the existing plan configuration.

## Phase 6 · SaaS features (in progress)

- [x] Review subscriptions, permissions, jobs, notifications and tenant boundaries.
- [x] Build owner billing, centralized quotas and signed test webhook handling.
- [x] Verify Stripe flows with test fixtures and record external integration limits.
- [x] Deliver recipient-specific live notifications and distributed job processing.
- [x] Add workspace security and platform administration with audit trails.
- [ ] Extend local demo fixtures and verify isolation, workflows and regressions.

Phase 7 regression runs included billing, suspension, tenant isolation and two Redis-backed API instances. Rechecking the Phase 6 demo seed against the development database remains separate.

## Phase 7 · Production readiness

- [x] Add coverage thresholds, security and dependency failure tests, mobile keyboard and axe checks. Repair the membership journey to use the Team page.
- [x] Upgrade the MongoDB driver through Mongoose and the local replica-set runner. Migrate deprecated update options and check the lockfile with npm audit.
- [x] Add bounded MongoDB readiness, Redis worker checks, shutdown draining, single-proxy configuration, private API responses and static asset compression and caching.
- [x] Build separate production web and non-root API images, persist uploads and certificates, and verify an isolated Compose deployment over HTTPS.
- [x] Add a GitHub Actions pipeline and document setup, monitoring, release checks and rollback in [the deployment guide](docs/DEPLOYMENT.md).
- [ ] Run the workflow on a hosted runner, provision a target and verify external TLS, SMTP, backups, restore, rollback and realistic sustained traffic. Add malware scanning before public attachment intake.

Verified 15 December 2026 on Windows with Node 24.12.0, MongoDB 8.3.2, Docker Desktop and Chrome. ESLint, Vite production build, git diff --check and npm audit passed with zero reported npm vulnerabilities. With disposable Redis, 61 Vitest tests across nine files and all nine Playwright journeys passed. V8 coverage of server/src excluding server.js measured 89.95% statements, 83.70% branches, 90.90% functions and 93.78% lines. Automated accessibility checks cover login and registration at 360 px. No full accessibility audit was performed.

The production-mode Compose check used Caddy, MongoDB 8.0 and Redis 7. It verified TLS using the local CA, SPA deep links, missing assets and API routes, cache policy, gzip, unauthorized access, non-root upload permissions, authenticated WebSocket upgrades, dashboard totals and Redis loss and recovery. Ten clients completed 100 authenticated dashboard reads for one workspace with 500 tasks and 100 readiness probes at 110 requests/s combined. Mixed p95 was 233 ms and p99 was 309 ms on this run. This short local result does not establish production capacity.

No Git remote, public target or production environment file was configured. No public deployment, external mail, live payments or hosted CI run was performed.

## Repository review · 15 December 2026

- [x] Review the application structure, workspace permissions, API routes and data access. Require a valid private-project scope and delivery time for mention updates. Prevent late client responses and refreshes from crossing account changes. Clear cached platform queries on logout.
- [x] Reject invalid success envelopes, add retry and empty states for mentions and task history, and distinguish missing attachments from a failed request. Fix same-page search navigation to the Team profile and use stable IDs for Kanban destinations.
- [x] Carry late recommendations into today. Keep unknown experience separate from zero, score known zero-hour work independently of missing estimates and avoid double-counting suggested spare capacity. Remove artificial deadline pressure for known zero effort when no deadline or milestone was missed.
- [x] Validate billing periods and calculate all quota categories against one plan snapshot. Batch active membership lookups for workspace switching, project only needed fields for task and search queries, and index task relationships, calendar dates and risk results in memory. Remove the unused ProjectList component, csv-parse and swagger-ui-express.
- [x] Improve sidebar scrolling, spacing, focus access, toolbar targets, contrast, numeric alignment and reduced-motion support. Add phone-width coverage for 16 workspace pages and anonymous access tests derived from OpenAPI.

The initial phone sweep found low-contrast empty board lanes and a calendar scroll region missing keyboard focus. Both passed after correction. The full Redis-backed verification passed 149/149 Vitest checks in 12 files, including 81 bearer authentication checks, and 10/10 Chrome journeys. Server V8 coverage excluding server.js was 90.72% statements, 84.75% branches, 91.92% functions and 94.55% lines. ESLint, Vite production build, git diff --check and npm audit passed. The npm audit reported zero known vulnerabilities. A pattern scan of tracked and non-ignored source files found no matching private keys, credential-bearing MongoDB URLs or high-confidence payment and AWS key patterns. Git history and external secret stores were outside that scan.

The full browser run measured 1,545 ms from dashboard navigation to metrics and donut rendering on its fixture. Both Docker HTTPS runs passed authenticated Socket.IO, dashboard totals, response headers, gzip, SPA fallback, upload permissions and Redis loss and recovery. The workload was 100 dashboard reads for one owner with 500 open tasks and 100 readiness probes at concurrency 10.

| Local test | Requests/s | p95 | p99 |
| --- | ---: | ---: | ---: |
| During the regression suite | 83 | 321 ms | 405 ms |
| Repeat | 122 | 192 ms | 290 ms |

After the final toolbar alignment change and expanded administrator assertions, the production build and all three targeted Chrome journeys passed again. These covered board collaboration and files, billing and administration including Subscriptions and Security events, and the mobile workspace sweep including same-page member search.

Remaining work includes real SMTP and hosted Stripe test integration, hosted CI, external deployment, restore and rollback drills, attachment scanning, sustained multi-tenant writes and load testing, and manual accessibility checks across browsers and assistive technologies. The board still loads task pages into memory. The API still uses per-process rate limits and local attachment storage. The mobile sweep does not cover every populated state, dialog or role. Anonymous checks do not prove every successful API path. No public launch or production-readiness sign-off was performed.
