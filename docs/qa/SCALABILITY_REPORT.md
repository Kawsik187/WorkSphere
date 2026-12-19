# WorkSphere — Scalability Report

**Audit Date:** 2026-12-16

## 1. Architectural Scalability Assessment

- **Stateless Auth & Horizontal Scaling:** Access JWTs are stateless, while session revocation checks MongoDB (`Session.exists`). Socket.IO supports `@socket.io/redis-adapter` (`server/src/sockets/live.js:21-25`), and BullMQ coordinates background sweeps across instances using slot-based `jobId`s (`server/src/services/queue.js:67-79`).
- **Current Horizontal Scaling Blockers:**
  1. **Process-Local Rate Limiting (`WS-004`):** `express-rate-limit` uses default `MemoryStore` in `server/src/routes/auth.js` and `server/src/middleware/tenant.js`. Multi-instance deployments require a Redis-backed rate-limit store.
  2. **Local Attachment Storage (`STORAGE_DRIVER=local`):** `server/src/services/storage.js` writes to local disk (`UPLOAD_DIRECTORY`). Multi-node scaling requires shared/object storage (e.g. S3-compatible) or a single API replica with a mounted volume (`docs/DEPLOYMENT.md:21`).
  3. **Per-Workspace Write Serialization:** `work.mutate` increments `Tenant.revision` inside MongoDB transactions (`server/src/services/tenants.js:28-34,52-61`). This prevents cross-tenant noisy-neighbor lock contention (since locks are per-tenant), but high write concurrency *within a single large workspace* will serialize and trigger transaction retries.
- **Noisy-Neighbor & Resource Controls:**
  - Per-user (`180/min`) and per-tenant (`900/min`) rate limits bound API abuse.
  - Query limits are bounded (`tasks.listTasks` 500 rows, `search` 20/page, `calendar` 5,000 rows in 62 days, `audit` 5,000 export cap).
  - Exception: `GET /api/v1/admin/tenants?plan=...` (`WS-003`) queries all `Subscription` documents without pagination/filter pushdown.
