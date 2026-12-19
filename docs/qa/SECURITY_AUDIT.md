# WorkSphere — Comprehensive Security Audit

**Audit Date:** 2026-12-16  
**References:** OWASP ASVS, OWASP Top 10, OWASP API Security Top 10 (assessment references only; not formal compliance).

## 1. Executive Security Summary

- **Critical Findings:** 0
- **High Findings:** 0
- **Medium Findings:** 3 (`WS-003` unbounded billing query in admin tenant filter; `WS-004` missing rate limit on `/auth/refresh` and `/auth/logout` + in-memory rate limit store; `WS-008` malware scanning absent on file uploads — documented operational control)
- **Low Findings:** 1 (`WS-009` Google OAuth env vars in `.env.example` with no implemented routes)

## 2. Authentication & Session Security

- **Password Hashing:** `bcrypt` cost factor 12 with 72-byte ceiling enforced in `server/src/validators/auth.js` (`register`, `login`, `change`, `reset`) and dummy hash comparison on unknown email to mitigate timing-based enumeration (`server/src/services/auth.js:12,146`).
- **JWT Signing & Validation:** Separate `JWT_ACCESS_SECRET` and `JWT_REFRESH_SECRET` (minimum 32 chars in production, validated unequal in `server/src/config/index.js:47`). `jwt.verify` pins `algorithms: ['HS256']`, `issuer: 'worksphere'`, and `audience: 'access' | 'refresh'` (`server/src/services/auth.js:26-30`).
- **Refresh Token Rotation & Reuse Detection:** `ws_refresh` cookie is `HttpOnly`, `SameSite=Strict`, `Secure` in production, scoped to `/api/v1/auth` (`server/src/routes/auth.js:11`). Only SHA-256 digest is stored in `Session`. Atomic `findOneAndUpdate` on `{ _id: sid, userId: sub, digest: hash(token) }` detects token replay, deletes the session, and logs `refresh.rejected` (`server/src/services/auth.js:56-68`).
- **CSRF & Origin Protection:** `server/src/app.js:25-41` rejects foreign `Origin` headers and requires `Origin === CLIENT_URL`, `X-WorkSphere: 1`, and `application/json` (except Stripe webhook raw body and multipart attachment upload) on all non-GET/HEAD requests.
- **Finding (`WS-004`, Medium):** `/api/v1/auth/refresh` and `/api/v1/auth/logout` in `server/src/routes/auth.js:39-44` lack rate-limiting middleware, and `express-rate-limit` uses process-local `MemoryStore` (per-instance in horizontal scaling).

## 3. Authorization & Multi-Tenant Isolation

- **Tenant Resolution:** Routes accept only `slug` (`server/src/middleware/tenant.js:14-20`). `tenantId` is resolved server-side from MongoDB and injected into `repository(tenantId)`.
- **Repository Scoping:** `server/src/repositories/index.js` enforces `tenantId` on all `one`, `list`, `count`, `create`, `update`, `many`, `remove`, and `aggregate` calls, blocks `$` operators outside `['$set', '$unset', '$inc', '$pull', '$addToSet']`, forbids mutating `tenantId` or `_id`, and restricts aggregation stages (no `$lookup` cross-collection joins).
- **Private Project Isolation:** `visibleProjects(userId)` (`server/src/policies/access.js:45-47`) is enforced across projects, tasks, search, calendar, mentions, analytics, risk assessments, and Socket.IO delivery.
- **RBAC & SuperAdmin Separation:** Verified via `server/tests/security/tenants.test.js` (11/11 passing) and `server/tests/integration/contract.test.js` (81/81 anonymous boundary checks passing). SuperAdmin has no implicit tenant access (`server/src/routes/admin.js`).

## 4. Input Validation, File Security & Secrets

- **Validation:** Strict Zod schemas (`z.strictObject`) reject unexpected fields (mass assignment protection).
- **CSV Formula Injection:** Both `server/src/services/audit.js:113` and `server/src/services/analytics.js:283` prefix formula-leading characters (`=`, `+`, `-`, `@`, `\t`, `\r`, `\n`) with `'`.
- **File Uploads (`server/src/services/storage.js`):** Enforces 5 MiB per-file limit, 100 MiB tenant quota, filename sanitization, allowlisted extensions (`png`, `jpg`, `pdf`, `docx`, `xlsx`, `pptx`), and `file-type` magic-byte verification matching extension and MIME type. Files are stored outside web root with randomized 64-hex keys and served with `Content-Disposition: attachment`. **Limitation (`WS-008`):** No malware/antivirus scanning is integrated.
- **Secrets & Dependencies:** `npm audit` reported **0 vulnerabilities** across 689 dependencies. Source scan of `server/src` and `client/src` found 0 dangerous sinks (`eval`, `innerHTML`, `dangerouslySetInnerHTML`) and 0 exposed secrets. `.env` and `.local/` are gitignored.

## 5. Stripe & Billing Security

- **Webhook Verification (`server/src/services/billing.js:146-170`):** Uses `express.raw` (`256kb` limit) before JSON parser, verifies `stripe-signature` via `stripe.webhooks.constructEvent`, rejects `livemode !== false`, resolves workspace strictly via server-stored `stripeCustomerId`, reloads subscription from Stripe API, verifies workspace metadata & price IDs, and records unique `Receipt` per `eventId` inside a MongoDB transaction.
- **Quota Enforcement:** `server/src/services/entitlements.js` enforces Free/Pro/Enterprise limits inside `work.mutate` transactions with `Tenant.revision` locking, verified under concurrent contention in `server/tests/integration/saas.test.js`.
