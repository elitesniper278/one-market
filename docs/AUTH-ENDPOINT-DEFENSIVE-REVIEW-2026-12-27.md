# ONE MARKET — Authentication endpoint defensive review

Date: 27 December 2026  
Scope: supplied source archive only (`src/routes/auth.ts`, `src/security/auth.ts`, `src/server.ts`, and route ownership/role guards). No production host, real account, payment account, or third-party system was contacted.

## Changes made in this review

1. **Session fixation at login:** confirmed the login route regenerates the Express session before assigning the authenticated user. Registration no longer creates an authenticated session; the client must sign in through the session-rotation path.
2. **Registration account enumeration:** removed the explicit `409 account_unavailable` response. Existing and newly accepted email addresses now receive the same generic `202` response. A concurrent unique-email collision (`P2002`) returns that same response. The duplicate path performs a dummy Argon2 verification to reduce obvious timing differences.
3. **Stale identity on `/auth/me`:** added `requireAuth`, which reloads the user and current role from the database, destroys sessions for disabled/missing users, and sets `Cache-Control: no-store`. The endpoint no longer trusts a role cached in the session as authoritative.
4. **Regression source checks:** added `npm run check:auth-security` for session rotation, generic registration responses, live identity checks, CSRF/Origin enforcement, owner-only money actions, callback authentication, and principal-scoped resource access.

## Findings by requested attack class

### Session fixation — source-level controls present
- Login calls `req.session.regenerate()` before setting `userId` and role.
- Session cookies are HttpOnly, SameSite=Lax, eight-hour expiry, and Secure in production.
- Registration no longer authenticates the browser automatically, avoiding a session-establishment path that did not rotate the session.
- **Not dynamically verified:** no HTTP test harness or running Redis/database was available.

### CSRF bypass — source-level controls present, dynamic verification outstanding
- A session-bound random synchronizer token is issued by `/api/security/csrf` and persisted server-side.
- State-changing API methods require `X-CSRF-Token` and a matching exact `Origin`.
- Only the Flutterwave webhook and USSD callback are exempt from browser CSRF; those callbacks independently validate a configured secret using constant-time comparison.
- **Residual concern:** same-site sibling-subdomain threat model and deployment Origin/CORS behavior need browser integration tests. The webhook's secret-hash model must be checked against the provider's current signing guidance before production.

### Account enumeration — registration response hardened; verification remains incomplete
- Login returns the same `401 invalid_credentials` for unknown, disabled, and wrong-password accounts and performs dummy Argon2 verification for unknown addresses.
- Registration no longer returns a distinct conflict status/body for an existing email; duplicate path performs dummy Argon2 verification.
- **Residual concern:** response-time distributions have not been measured statistically. Email verification and secure password recovery are not implemented; do not treat registration's generic message as an email-verification flow.

### Privilege escalation — database-backed role checks found
- `requireRole` reloads the account role and disabled state from the database on each privileged request; it does not authorize from the session's cached role.
- Admin/moderator queues use `ADMIN`/`MODERATOR`; money decisions, refunds, payouts, dispute resolution, and settlement reconciliation are guarded as `ADMIN`-only.
- **Residual concern:** no end-to-end role matrix was executed against a populated database. Role assignment/admin bootstrap controls and mandatory staff MFA remain separate launch blockers.

### Unauthorized access / IDOR — ownership scoping found on inspected paths
- Buyer order/payment reads and checkout are scoped to the authenticated buyer.
- Seller inquiry/order/delivery-code actions are scoped to the authenticated seller profile/user.
- Admin resources are protected by role middleware.
- **Residual concern:** source pattern checks are not proof that every object route is safe. A full route-by-route authorization matrix and two-account API tests are still required, especially for dispute/refund/payout state transitions and nested relations.

## Tests executed

- `npm run check:source` — PASS.
- `npm run check:security` — PASS.
- `npm run check:auth-security` — PASS.
- Full TypeScript build, database-backed API tests, Redis-backed session/CSRF tests, browser tests, dependency audit, and penetration test — NOT RUN. `node_modules` is absent in this archive environment, and no live database/Redis services were provisioned.

## Release decision

**NOT PRODUCTION READY.** The review improved registration enumeration behavior and stale `/me` identity handling, and confirmed important existing protections in source. It does not certify CSRF resistance, IDOR resistance, MFA, email verification, recovery, or the complete seven-item security program. Keep live payments disabled until dynamic tests, provider configuration, full build, and independent penetration testing pass.
