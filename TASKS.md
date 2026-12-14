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

## Remaining phases

- [ ] 2. Add workspace onboarding and switching, trusted tenant resolution, active membership, project visibility, role policies, ownership and invitation acceptance. Test cross-tenant isolation before starting Phase 3. Existing schemas and repository helpers alone do not establish isolation.
- [ ] 3. Implement persistent team, project and task management, board, files, calendar and search. Test lifecycle and conflicts.
- [ ] 4. Aggregate authorized metrics, trends and progress.
- [ ] 5. Test scoring and workload, integrate rules, alerts and background jobs.
- [ ] 6. Add realtime updates, plans, billing, administration, security center and full demo fixtures.
- [ ] 7. Expand coverage, accessibility and load checks. Add container orchestration, CI and deployment verification.
