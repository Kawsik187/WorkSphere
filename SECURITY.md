# WorkSphere security notes

## Boundaries and threats

Protect account data against forged requests, password guessing, token replay, injection and session theft. Express rejects foreign origins. Browser writes additionally require an exact origin, a custom request header and JSON except for the dedicated multipart file endpoint. The client uses same-origin proxying. Helmet and strict Zod bodies supplement explicit field selection. The login, recovery and email routes use process-local rate limits. Rejected origins and authentication failures generate events without logging credentials.

Passwords use bcrypt with cost 12 and a 72-byte input ceiling. Access and refresh JWTs use different signing keys and audiences. Session revocation takes effect on the next authorized request. Refresh credentials are HttpOnly, SameSite Strict and Secure in production. Only a SHA-256 digest is stored for each active refresh credential. Reuse revokes that session. Rotations from unsynchronized clients can require a fresh login.

Verification and recovery tokens use 32 random bytes. The database stores digests and enforces expiry on consumption. Recovery links last 30 minutes and verification links last 24 hours. Links use URL fragments and require a submitted action. Reset and password change revoke all sessions. Expired session and token records have TTL indexes.

## Project data and files

- Project visibility bounds task lists, linked tasks, activity, attachments, search and calendar events. Managers can assign only active members of the project team. Employees can change only their own assigned task status, order and recorded hours. The server checks permissions again inside the transaction.
- Attachments require authenticated, authorized reads and writes. PNG, JPEG, PDF, DOCX, XLSX and PPTX are accepted only when extension, MIME type and detected signature agree. Downloads use attachment disposition. Only an uploader or authorized manager may remove an attachment. Archived projects are read-only.
- Signature detection cannot establish that a file is safe. **Require malware scanning before any untrusted public deployment.** Add quarantine, deep document validation and request limits at the proxy. Never mount the private storage directory under a public or Vite-served path. Back up file bytes and MongoDB together. Configure a private persistent volume outside the repository in production.
- The multipart parser buffers one bounded file in memory per request. The default per-file limit is 5 MiB and per-workspace quota is 100 MiB. Keep these values conservative. Local file cleanup and database commits are separate operations. Reconcile abandoned files after crashes.
- Task deletion removes comments and task notifications after incoming links and files have been removed. Activity and audit records remain. Archiving a project preserves data and permits restoration within the active project quota.

## Planning, messages and rules

- Assignment previews require recommendation permission. Workload and matching only use visible projects. Team risk assessments exclude other private projects. The task mutation checks the final assignee and version independently of the preview.
- Message lists, unread counts, read receipts and digest counts are scoped to the recipient. The server checks project visibility again and withholds risk messages after loss of role permission. The client verifies access before opening a resource. Email digests include a count and a workspace link without task or project details.
- Rule configuration accepts enumerated triggers, typed conditions and fixed actions. No executable code is accepted. Rules belong to their creator and consume the workspace quota. The executor rechecks active membership, management authority, account status and project access. Execution history uses the viewer's current project scope. Actions do not recursively dispatch rules.

## Limits and operational guidance

- The deployment image excludes local data, development scripts and environment files. Mount uploads privately. Keep the API port unpublished when TRUST_PROXY_HOPS=1. Only the directly connected Caddy proxy should supply the forwarded client address. Use the default zero for direct service. A CDN or additional proxy requires a separate trust review.
- Keep production credentials in the restricted host environment file or a secret manager. The deployment rehearsal uses disposable credentials and data. Never use its database overlay for production. See the [deployment guide](docs/DEPLOYMENT.md).

- Workspace APIs require verification. Tenant resolution and server role checks are mandatory. Platform administrators have no implicit access. Unavailable workspaces return 404 and log rejected access without exposing outsider details to workspace members. See ARCHITECTURE.md for the policy matrix.
- Invitation links contain a random 32-byte secret in the fragment. Only its digest is stored in the database. A verified matching account must explicitly accept. Removing a member also clears project membership and incomplete assignments. Ownership transfer and soft deletion require password confirmation. Transfer cancels pending invitations.
- Workspace deletion reserves the slug and retains data. There is no automatic purge or self-service recovery. Private projects can become inaccessible if their last authorized member leaves. Review private project access before removing managers.
- Server permissions apply on each request. Previously rendered content can remain on screen until the next refresh. Socket.IO authenticates clients and checks authorization again before sending invalidations. Removed members are disconnected on membership updates. Session changes are rechecked at delivery. No external data cache is active.
- Keep development MongoDB, local credential files and the plaintext mail directory private. Local MongoDB has no authentication. The demo seed is restricted to the default local URI and disabled in production.
- SMTP is synchronous with limited retries and no durable queue. Delivery, shared rate limits, proxy trust, monitoring, backup, retention and incident response require validation before launch. Authentication events currently have no automatic purge.
- No third-party sign-in or multifactor login is enabled. Registration reports existing email addresses. Do not claim regulatory compliance.
- Report security concerns privately to the repository owner. Include the affected version, expected and observed behavior and redacted reproduction steps. Never include passwords, usable links, cookies or live account data.


## Billing, administration and logging

- All plans enforce authentication, membership, project permissions, session controls, attachment access, essential audit logs and security monitoring. Only billing.manage may start a Checkout or portal session. Browser returns do not confer access. The webhook is the sole raw-body exception to browser write protections. The Stripe SDK checks its signature before processing. Keep signing secrets, test keys and hosted invoice URLs private. WorkSphere stores no card data.
- A verified, active global SuperAdmin can review permitted metadata and change organization status. This grants no project visibility. Suspension requires a reason, records a separate platform event, and blocks all tenant routes including owner billing and recovery. Reactivation requires a platform administrator. Suspension preserves subscriptions. Verified Stripe events may still update billing while suspended. The scheduler skips suspended tenants. An email already handed to a provider cannot be recalled.
- Audit records have no edit or delete routes. Routine actions use info. Membership changes, denied workspace access and billing administration use warning. Ownership transfer, workspace deletion or suspension and rejected token refreshes use high. Critical is reserved for confirmed severe incidents. A denied workspace request records a generic event without exposing foreign IDs to tenant viewers. Audit detail uses an allowlist. Administrative reasons remain platform-only and must omit secrets and personal data.
- Audit, platform and billing receipt records remain until an operator applies a retention policy. No automatic purge is configured. Establish appropriate retention and backups before production. Audit export includes up to 5,000 matching events. Date filters use UTC. Protect downloaded files.
- Production requires Redis, rejects demo mode and grants no simulated paid privileges. The local seed creates a separate randomized administrator only against the default loopback database. Never migrate local accounts into production. Use separate Redis access controls per environment. Redis carries invalidation metadata and job identifiers. MongoDB remains authoritative for membership and permission checks.
