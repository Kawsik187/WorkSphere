# WorkSphere architecture

## Phase 1 runtime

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
  USER ||--o{ MEMBERSHIP : planned
  TENANT ||--o{ MEMBERSHIP : planned
  TENANT ||--o{ PROJECT : planned
  PROJECT ||--o{ TASK : planned
```

## Phase boundaries

The account layout implements profile, password and session management. The marketing preview is client-only sample state. It never writes tenant records. The current tenant schemas and repository are groundwork. No HTTP endpoint exposes tenant resources.

Phase 2 will bind workspace selection to the URL, partition queries by user and slug and verify active membership before constructing scoped repositories. Project visibility must narrow derived data too. Use transactions for membership, quotas and graph mutations. Introduce sockets only after access policies have isolation tests. Emit after commit and refetch through authorized APIs.

For later scheduling modules, use date-only calendar deadlines and UTC event instants. Normalize effort to hours. Deterministic rules should keep recommendations explainable and assignments manual.
