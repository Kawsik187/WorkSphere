# Phase 1 security notes

## Boundaries and threats

Protect account data against forged requests, password guessing, token replay, injection and session theft. Express rejects foreign origins. Writes additionally require an exact origin, JSON and a custom request header. The client uses same-origin proxying. Helmet and strict Zod bodies supplement explicit field selection. The login, recovery and email routes use process-local rate limits. Rejected origins and authentication failures generate events without logging credentials.

Passwords use bcrypt with cost 12 and a 72-byte input ceiling. Access and refresh JWTs use different signing keys and audiences. Session revocation takes effect on the next authorized request. Refresh credentials are HttpOnly, SameSite Strict and Secure in production. Only a SHA-256 digest is stored for each active refresh credential. Reuse revokes that session. Rotations from unsynchronized clients can require a fresh login.

Verification and recovery tokens use 32 random bytes. The database stores digests and enforces expiry on consumption. Recovery links last 30 minutes and verification links last 24 hours. Links use URL fragments and require a submitted action. Reset and password change revoke all sessions. Expired session and token records have TTL indexes.

## Limits and operational guidance

- Account features are available before email verification. Tenant operations are absent. Future invitation acceptance must verify the authenticated email and tenant membership rules. Existing repository helpers have no isolation certification.
- Keep development MongoDB, local credential files and the plaintext mail directory private. Local MongoDB has no authentication. The demo seed is restricted to the default local URI and disabled in production.
- SMTP is synchronous with limited retries and no durable queue. Delivery, shared rate limits, proxy trust, monitoring, backup, retention and incident response require validation before launch. Authentication events currently have no automatic purge.
- No third-party sign-in or multifactor login is enabled. Registration reports existing email addresses. Do not claim regulatory compliance.
- Report security concerns privately to the repository owner. Include the affected version, expected and observed behavior and redacted reproduction steps. Never include passwords, usable links, cookies or live account data.
