# WorkSphere architecture

## Runtime

A modular monolith keeps session checks and transactional account changes in one Express process. npm workspaces share a lockfile. Vite serves the React client locally and proxies API requests through the browser’s origin.

```mermaid
flowchart LR
  Browser --> Router[React Router]
  Router --> Context[Auth and theme providers]
  Context --> Query[TanStack Query]
  Query --> API[JSON client]
  Router --> Forms[React Hook Form]
  Forms --> API
  API --> Express[Express and Helmet]
  Express --> Routes[Routes and Zod validation]
  Routes --> Auth[Auth service]
  Auth --> Mongo[(MongoDB replica set)]
  Auth --> Mail[SMTP or development outbox]
```

The identity query restores sessions after a reload. Access tokens live in memory. The browser sends the refresh cookie only to the auth path. The client serializes refresh attempts with Web Locks where available and coalesces requests in the same tab. Profile preferences persist in MongoDB. Local storage holds only presentation state and a logout signal.

```mermaid
sequenceDiagram
  participant UI
  participant API
  participant DB
  UI->>API: Login with JSON and origin header
  API->>DB: Validate account and create session with digest
  API-->>UI: User, access JWT and HttpOnly cookie
  UI->>API: Bearer request
  API->>DB: Check active user and unexpired session
  API-->>UI: Account data
  UI->>API: Refresh with cookie and CSRF header
  API->>DB: Atomically compare and replace digest
  alt Current token
    API-->>UI: New access JWT and replacement cookie
  else Replayed token
    API->>DB: Revoke session and record event
    API-->>UI: 401
  end
```

```mermaid
erDiagram
  USER ||--o{ SESSION : opens
  USER ||--o{ TOKEN : requests
  USER o|--o{ EVENT : generates
  USER ||--o{ MEMBERSHIP : contains
  TENANT ||--o{ MEMBERSHIP : contains
  TENANT ||--o{ PROJECT : contains
  PROJECT ||--o{ TASK : contains
```

## Workspace access

The directory reads workspace IDs from the authenticated account. These IDs help with discovery. Every entry must still match an active tenant and an active membership. Creation, acceptance and removal maintain the directory within the same transaction as membership changes.

```mermaid
flowchart TD
  Request --> Session[Validate access, session, active user and verified email]
  Session --> Tenant[Resolve active workspace by slug]
  Tenant --> Member[Read active membership by tenant and user]
  Member --> Policy[Check permissions for this role]
  Policy --> Body[Validate strict request schema]
  Body --> Read[Scoped repository and project visibility]
  Body --> Write[Transaction and workspace revision increment]
  Write --> Check[Recheck membership and permissions]
  Check --> Persist[Scoped writes, counters and audit]
  Persist --> Commit
  Commit --> Mail[Send invitation after commit]
```

The route layer only accepts a workspace slug. Tenant identifiers come from the database. Repositories enforce tenantId for create, read, count, update, aggregation and deletion. The tenant key is immutable and mutation operators are restricted. Aggregations begin with a scoped match and support a limited set of stages. Cross-collection stages are excluded. Callers construct their own filters from validated inputs.

Writes increment the workspace revision before reading mutable policies or checking quotas. Concurrent writes to the same workspace conflict and MongoDB retries transient transaction failures. This deliberately serializes writes per workspace. A verified recipient can join without prior membership using a matching single-use invitation. Acceptance still locks an active tenant, checks the hashed credential and email, and enforces capacity. Resends rotate the secret. Invitations expire after seven days.

| Role | Implemented access |
| --- | --- |
| Employee | Workspace overview, team directory, own workspace profile, visible projects, assigned status and hours, comments and attachments |
| Manager | Employee permissions plus project and task management, team assignment and project reports |
| Owner | Manager permissions plus invitations, roles, removal, settings, ownership transfer and soft deletion |
| Platform administrator | No implicit workspace access |

Private projects require explicit membership for every role. Workspace projects are visible to all active members. The frontend uses the permission list from the server. TanStack Query keys include account and tenant path, inactive workspace queries are discarded, and mutations invalidate the signed-in user's workspace data. Open pages also poll every 30 seconds and refresh on focus. Revoked credentials cannot fetch new data after revocation commits. The API does not cache private responses in Redis.

Workspace settings store the next onboarding step. The initial project template creates real tasks and updates the setup step in the same transaction. The marketing preview is independent sample state. Project and task edits use the same transactional permission checks.

## Project delivery

The workspace slug and authenticated account identify the scope. A task's stored projectId is checked against visible projects before single-record operations. Lists, search, calendar, notifications and progress reports restrict their inputs before processing results. A task number is unique within one workspace. The client reads tasks in 500-row cursor pages, then filters and sorts locally. The current implementation favors small teams. It does not virtualize the full list.

Task edits, moves and deletes require the current version. The workspace revision serializes graph and quota changes, and each task write checks its expected version. Links must stay inside one project. The graph traversal follows both parents and dependencies to reject cycles. Board positions are ordered within a project and status. Inserting between two cards uses a midpoint and rebalances when precision runs out. Reordering does not change the completion timestamp. Completion percentage counts tasks equally and hour totals are separate.

```mermaid
sequenceDiagram
  participant Editor
  participant API
  participant MongoDB
  participant Socket
  participant Viewer
  Editor->>API: PATCH move with version and optional beforeId
  API->>MongoDB: Check membership, project, version and destination
  alt Conflict
    API-->>Editor: 409 and reload
  else Commit
    MongoDB-->>API: Saved task, version and activity
    API-->>Editor: Updated task
    API->>Socket: Invalidate after commit
    Socket->>MongoDB: Recheck session, membership and project
    Socket-->>Viewer: Event name only
    Viewer->>API: Refetch authorized data
  end
```

The server assigns authenticated sockets to tenant rooms and checks access per recipient. Project-specific notifications carry no record payload. Access changes trigger a general workspace refresh to clear formerly visible records. Membership removal disconnects the affected clients. Reconnects refresh server state. Redis relays event names and scope between API processes. Each process authorizes its own recipients. Multiple replicas still require shared attachment storage and shared throttling.

The file adapter stages validated bytes at a random private path. A transaction rechecks project access, aggregate storage usage and task state before committing metadata. Failed transactions discard the staged file. Deletion commits metadata removal before unlinking. Operators must reconcile orphaned files after an unclean stop.

## Dashboards and analytics

The dashboard, analytics and CSV handlers share a report builder. It first selects visible, unarchived projects within the tenant. Task, activity and risk queries use those project IDs. Employee dashboards restrict tasks by assignee and events by author. Team reports and CSV downloads require `analytics.read`. The CSV handler records `report.exported` with the filters and quotes fields, escaping embedded quotes and prefixing formula-like values with an apostrophe.

MongoDB converts timestamps to local dates in the workspace time zone. Daily series include zero-count dates. Weekly buckets start on Monday and clip to the requested dates. Completion trends use the task's stored completion timestamp. Overdue trends group currently open, late tasks by due date. Reassignment, reopening and changes to visibility can therefore change past reports.

Workload sums remaining hours when available and falls back to estimates. Missing effort is counted separately. Project risk comes from the stored assessment, with unassessed projects shown separately. The dashboard returns five recent open assignments and five upcoming tasks. Activity pages contain eight events. The CSV includes daily and weekly counts across the full interval.

## Phase 5 planning and delivery rules

### Capacity and assignment

The planning pages use rolling seven-day and thirty-day windows starting today in the workspace time zone. Weekly capacity is prorated over calendar days. Remaining hours take precedence over estimated hours. An open task's effort is spread evenly from the later of today and its start through its deadline. Overdue work carries into today. Undated work uses seven days. Only overlapping days count. The workload page excludes completed tasks and archived projects. Employees receive their own allocations. Managers and owners can filter the visible team by project and department.

Workload is allocated hours divided by capacity. Below 50% is available, 50–85% balanced, above 85% through 100% near capacity and above 100% overloaded. Zero capacity yields no percentage. An unknown estimate makes the allocation a lower bound and available hours an upper bound. Team availability sums positive free hours across people, so an overload on one person does not cancel another person's availability.

The ranker compares active project participants with active accounts across visible work. It excludes the edited task. It returns at most three candidates, breaking ties by free hours then ID. Scores use 45% normalized skill coverage, 35% capacity and 20% relevant experience. Skills are trimmed, lowercased and deduplicated. No required skills and missing experience each use a neutral 50 for that component. Experience earns 20 points per configured year up to 100. Capacity is the percentage of requested hours that fits, capped at 100. When effort is missing, the free fraction of capacity is used with a warning. Priority is passed through for review. The saved assignment still requires a validated task mutation.

### Risk and background processing

Risk Center calculates on demand. The API also refreshes stored assessments on startup, every five minutes and shortly after live workspace changes. The worker resolves active tenants from MongoDB and takes the workspace revision lock in a transaction. Each monitored project has one latest assessment. Completed and archived projects leave monitoring. Analytics uses the stored snapshot, which can lag the Risk Center.

The configurable weights in `server/src/services/risk.js` are 35 for deadline pressure, 25 for overdue work, 20 for blocked tasks, 10 for open high or urgent priorities and 10 for tasks unchanged for seven days. The last four components are percentages of open tasks. Pressure compares known remaining hours with capacity through the deadline, capped at 100. A missed milestone or deadline gives maximum pressure. Missing estimates set a floor of 50 and reduce confidence. Without a deadline, the comparison uses seven days. Other workspace-visible commitments reduce capacity. Other private projects never contribute to shared risk scores. Rounded scores enter Medium at 30, High at 60 and Critical at 80.

### Messages and automation

Notifications are keyed by tenant, recipient and event. Queries recheck project visibility and risk permissions, including reads and digest counts. Critical security, urgent overdue and critical risk events bypass ordinary preferences. Other deliveries respect the recipient's workspace settings. Routine project and status changes group by project and UTC day. Deadline alerts use the task and due date. Risk alerts fire on entry to High or Critical. Socket invalidations and 30-second polling refresh the client. A periodic scan may take up to five minutes to discover time-based changes.

The digest worker claims a membership's local date before emailing its unread count and a link after 08:00 outside quiet hours. A crash after the claim or exhausted mail retries can skip a digest for that day. The worker runs in the API process. Enable Redis to run the BullMQ scheduler. Large-workspace throughput remains unverified.

Managers and owners manage their own rules within the shared subscription quota. Validated rules match creation, assignment, status changes, overdue tasks or entry into a risk condition. Task events run in the write transaction. Time and risk triggers run during assessment. Each action checks the creator's current authority and project access. The maximum execution depth is one. Priority and label mutations increment the task version without dispatching another rule. A unique tenant, rule and event key prevents replay. Overdue keys use the task and due date. The history lists up to 100 recent results for visible projects and current rules. Expected failures such as an unavailable recipient are recorded. Database failures roll back the transaction.

### Tenant API additions

All paths below follow `/api/v1/tenants/{slug}`. The OpenAPI document lists the request schemas.

| Method | Path |
| --- | --- |
| GET | `/workload`, `/risks`, `/projects/{id}/risk`, `/tasks/{id}/recommendations` |
| POST | `/recommendations` |
| GET | `/notifications`, `/notifications/preferences` |
| PATCH | `/notifications/{id}/read`, `/notifications/read-all`, `/notifications/preferences` |
| GET, POST | `/automations` |
| PATCH, DELETE | `/automations/{id}` |
| PATCH | `/automations/{id}/enabled` |


## Phase 6 · Workspace subscriptions

The config module owns the catalog. Entitlements resolve the effective plan independently of roles. Quota checks count live documents under the existing workspace revision lock and MongoDB transaction, so failed transactions leave no reservations or counters to repair. Pending invitations do not reserve seats. Both sending and acceptance require a free seat. All non-archived projects count, including completed projects. All saved rules count, including disabled rules. Attachment bytes share the configured tenant cap. Downgrades retain data, allow reduction and block additions over quota. Free suspends all rules. Paid execution is capped at the effective rule limit.

Stripe test Checkout uses a stable customer key and per-workspace reservation, verifies existing subscriptions and checks for open sessions. The server selects the price. Only verified Stripe subscription data activates Stripe entitlements. A signed event resolves an existing customer and reloads the subscription. Workspace metadata, customer, test mode, price and period must match. The handler stores a unique Receipt per event, updates Subscription and writes audit records transactionally. A stale event cannot replace newer state. Redis workers also reconcile known nonterminal subscriptions hourly. Returning from checkout causes the browser to read server state.

Active and trialing Stripe subscriptions grant access through the verified period. Cancellation at period end preserves access until expiry. Incomplete, canceled, unpaid, past due, expired or unknown states fall back to Free immediately with zero grace. A failed invoice triggers an alert and a fresh status lookup. Only the status controls access. Test MRR sums configured prices for active, unexpired Stripe records. Simulations, trials, taxes, discounts and proration are excluded from MRR.

## Events and jobs

WebSocket-only Socket.IO needs upgrade forwarding and no polling affinity. Enabling HTTP long polling would require sticky sessions. API writes publish after commit. A MongoDB change stream delivers notifications to recipient rooms, checks suspension, and invalidates billing, risk and automation results per node. Sockets expire with their access tokens. The client refreshes credentials and resynchronizes on reconnect. Duplicate invalidations are safe. The 30-second fallback recovers missed events.

The Redis namespace includes a hash of the Mongo database name. Use isolated Redis deployments per environment. The shared BullMQ planning scheduler sweeps active tenants every five minutes. Stable per-tenant time slots suppress duplicate jobs. Changes also enqueue a delayed assessment. Strict job payloads carry only a workspace UUID. Workers reload active tenants and resolve resources in scope. Rules run under their creator’s current permissions. Digest claims enforce at-most-once attempts per member day. Authentication email stays synchronous. CSV exports are bounded and synchronous.

JOB_CONCURRENCY defaults to 3 per process. Jobs have three attempts with exponential backoff starting at one second. Invalid payloads fail without retry. Completed jobs are retained for up to a day or 1,000 entries, failed jobs for a week or 500 entries, with cleanup on subsequent completions. Shutdown closes workers, sockets, streams and MongoDB. Configure persistence, no eviction and authenticated private Redis in production.

## Phase 6 API

All paths use /api/v1. See /api/v1/openapi.json for validation, headers and errors.

| Method | Path | Access |
| --- | --- | --- |
| GET | /plans, /health, /ready | Public |
| POST | /webhooks/stripe | Signed raw Stripe test event |
| GET | /tenants/{slug}/billing, /billing/plans, /billing/usage under the same tenant | billing.manage |
| POST | /tenants/{slug}/billing/{checkout,portal,simulate} | billing.manage, simulation restricted to development |
| GET | /tenants/{slug}/security/overview, /audit-logs, /audit-logs/{id}, /audit-logs.csv under the same tenant | audit.read, export also requires export.read |
| GET | /admin/dashboard, /admin/tenants, /admin/tenants/{id}, /admin/audit-logs, /admin/system-health | Verified SuperAdmin |
| PATCH | /admin/tenants/{id}/status | Verified SuperAdmin with reason |

## Phase 7 · Deployment and availability

Caddy terminates TLS and serves the Vite build. It routes API requests and WebSocket upgrades to the private API container before applying the SPA fallback. Hashed assets have immutable one-year caching and compression. HTML requires revalidation. The API sets no-store, including on billing webhooks. Caddy replaces the forwarded client address and Compose configures Express to trust one hop. Direct Node instances default to zero trusted hops.

The production API runs as the node user with a read-only root filesystem and a private writable upload volume. MongoDB and Redis are external services in production. The local check overlay provisions both in a disposable network. The deployment remains single-host and single-API.

Liveness reports the HTTP process. Readiness checks the writable MongoDB primary with a 2.5-second command timeout, Redis connection states and the running worker. Shutdown marks the process unready before closing sockets, change streams, queues and the database, with a 30-second forced exit and a 35-second container grace period. SMTP delivery, storage capacity and queue latency require separate monitoring. See [operations](docs/DEPLOYMENT.md).
