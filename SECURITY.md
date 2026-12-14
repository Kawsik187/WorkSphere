# WorkSphere security notes

## Boundaries and threats

Protect account data against forged requests, password guessing, token replay, injection and session theft. Express rejects foreign origins. Writes additionally require an exact origin, JSON and a custom request header. The client uses same-origin proxying. Helmet and strict Zod bodies supplement explicit field selection. The login, recovery and email routes use process-local rate limits. Rejected origins and authentication failures generate events without logging credentials.

Passwords use bcrypt with cost 12 and a 72-byte input ceiling. Access and refresh JWTs use different signing keys and audiences. Session revocation takes effect on the next authorized request. Refresh credentials are HttpOnly, SameSite Strict and Secure in production. Only a SHA-256 digest is stored for each active refresh credential. Reuse revokes that session. Rotations from unsynchronized clients can require a fresh login.

Verification and recovery tokens use 32 random bytes. The database stores digests and enforces expiry on consumption. Recovery links last 30 minutes and verification links last 24 hours. Links use URL fragments and require a submitted action. Reset and password change revoke all sessions. Expired session and token records have TTL indexes.

## Limits and operational guidance

- Workspace APIs require verification. Tenant resolution and server role checks are mandatory. Platform administrators have no implicit access. Unavailable workspaces return 404 and log rejected access without exposing outsider details to workspace members. See ARCHITECTURE.md for the policy matrix.
- Invitation links contain a random 32-byte secret in the fragment. Only its digest is stored in the database. A verified matching account must explicitly accept. Removing a member also clears project membership and incomplete assignments. Ownership transfer and soft deletion require password confirmation. Transfer cancels pending invitations.
- Workspace deletion reserves the slug and retains data. There is no automatic purge or self-service recovery. Private projects can become inaccessible if their last authorized member leaves. Review private project access before removing managers.
- Server permissions apply on each request. Previously rendered content can remain on screen until the next refresh. No socket or external caching service is active.
- Keep development MongoDB, local credential files and the plaintext mail directory private. Local MongoDB has no authentication. The demo seed is restricted to the default local URI and disabled in production.
- SMTP is synchronous with limited retries and no durable queue. Delivery, shared rate limits, proxy trust, monitoring, backup, retention and incident response require validation before launch. Authentication events currently have no automatic purge.
- No third-party sign-in or multifactor login is enabled. Registration reports existing email addresses. Do not claim regulatory compliance.
- Report security concerns privately to the repository owner. Include the affected version, expected and observed behavior and redacted reproduction steps. Never include passwords, usable links, cookies or live account data.
