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

Private projects require explicit membership for every role. Workspace projects are visible to all active members. The frontend uses the permission list from the server. TanStack Query keys include account and tenant path, inactive workspace queries are discarded, and mutations invalidate the signed-in user's workspace data. Open pages also poll every 30 seconds and refresh on focus. Revoked credentials cannot fetch new data after revocation commits. Distributed cache invalidation remains future work.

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

The server assigns authenticated sockets to tenant rooms and checks access per recipient. Project-specific notifications carry no record payload. Access changes trigger a general workspace refresh to clear formerly visible records. Membership removal disconnects the affected clients. Reconnects refresh server state. Socket.IO currently runs in one process. Multiple replicas require shared storage, a Redis adapter and shared throttling.

The file adapter stages validated bytes at a random private path. A transaction rechecks project access, aggregate storage usage and task state before committing metadata. Failed transactions discard the staged file. Deletion commits metadata removal before unlinking. Operators must reconcile orphaned files after an unclean stop.
