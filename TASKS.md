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

## Remaining phases

- [ ] 3. Extend team and project management, implement full task editing, board, files, calendar and search. Test lifecycle and conflicts.
- [ ] 4. Aggregate authorized metrics, trends and progress.
- [ ] 5. Test scoring and workload, integrate rules, alerts and background jobs.
- [ ] 6. Add realtime updates, plans, billing, administration, security center and full demo fixtures.
- [ ] 7. Expand coverage, accessibility and load checks. Add container orchestration, CI and deployment verification.
