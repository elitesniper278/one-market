# ONE MARKET — defensive security assessment (27 December 2026)

## Scope and limitations

This is a source-level defensive review of the supplied ONE MARKET archive. It is not a penetration-test certification. No production URL, production credentials, payment account, customer data, or third-party system was targeted. Dynamic API tests, authenticated role-matrix tests, database concurrency tests, dependency CVE scanning, and browser end-to-end tests could not be completed because npm dependency installation repeatedly timed out in the available environment.

## Changes made in this pass

1. **Trusted proxy configuration:** removed the hard-coded one-hop production trust setting. The application now validates `TRUST_PROXY_HOPS` as an integer from 0 through 3 and uses that exact value. Operators must set it to the real ingress topology; do not guess. The example remains 0 (no proxy trusted).
2. **Seller identity approval:** found that the admin approval path accepted any seller verification row with `PENDING` status as sufficient evidence. Since sellers can submit the provider name/reference themselves, this was not proof that an identity provider had verified them. Approval now fails closed unless a trusted integration has recorded `PROVIDER_VERIFIED` evidence with a non-null provider reference. Until a genuine verification integration is implemented and writes this state, seller approval is intentionally blocked.
3. **Regression checks:** added `npm run check:security` to assert the proxy configuration, fail-closed seller verification, live database role lookup, and payment transition guards.

## Checks run

- `npm run check:source` — PASS.
- `npm run check:security` — PASS.
- ZIP integrity check — performed after packaging.
- Full TypeScript build/typecheck — NOT RUN TO COMPLETION; dependencies were unavailable.
- Prisma client generation/schema validation/migrations — NOT RUN.
- `npm audit` / dependency vulnerability scan — NOT RUN.
- API integration, browser E2E, concurrency, and authenticated permission tests — NOT RUN.

## Important remaining security and release blockers

- Add a trusted identity verification provider integration, webhook signature validation, replay protection, and staff evidence review before enabling seller approval.
- Move the delivery-code guess limiter in `src/routes/assurance.ts` from process-local `express-rate-limit` storage to shared Redis storage. Current in-memory counters are not shared across replicas and can reset on restart.
- Checkout duplicate-attempt prevention still needs a database-level uniqueness/claim mechanism and concurrent-request tests; application-level lookup alone is not race-proof.
- Add staff MFA, staff session re-authentication for money actions, least-privilege role separation, and a documented emergency access process.
- Add a baseline Prisma migration for a clean database, then validate every migration from an empty PostgreSQL database.
- Add transactional outbox/idempotency handling for notifications, payment callbacks, refunds, payout reconciliation, and stock reservations.
- Audit event records are application-level records, not tamper-evident immutable logs. Export to a separately controlled append-only store.
- Add secure upload storage, MIME/content validation, malware scanning, private object access, and retention controls before enabling identity or dispute evidence uploads.
- Add backup encryption, restore drills, alerting, secrets rotation, incident response, and rate-limit/abuse monitoring.
- Add automated tests for authorization (including IDOR), CSRF, webhook replay/signature failures, checkout races, stock races, delivery-code brute force, refund state transitions, and role changes.
- Complete Kenyan legal, tax, privacy, payment-provider, consumer-protection, and category-specific reviews before public launch.

## Release decision

**NOT PRODUCTION READY.** The changes in this pass reduce two concrete risks, but the full build, runtime test suite, payment settlement/refund flow, and independent penetration test remain outstanding. Keep payments disabled and do not expose admin or seller-verification functions to the public until the blockers above are addressed.
