# ONE MARKET remediation status — 23 December 2026

This document records changes made to the supplied source archive. It is not a security certification, legal opinion, or production-readiness approval.

## Changes implemented in this pass

- Replaced process-local API rate limiting with a Redis-backed fixed-window limiter shared across application replicas. Requests fail closed with HTTP 503 if the limiter store is unavailable.
- Added configurable trusted-proxy hop count (`TRUST_PROXY_HOPS`) rather than unconditionally trusting one proxy in production. Operators must set it to match their actual ingress topology.
- Added a dummy Argon2id verification path for unknown login accounts to reduce account-enumeration timing differences.
- Reworked USSD list selection to pin selected inquiry/listing IDs in the server-side USSD session state. Follow-up callbacks no longer re-query a changing list and reuse a numeric list position to select another record.
- Kept monetary verification in integer minor units and removed the `BigInt` to JavaScript `Number` comparison in payment verification. Provider amounts are parsed to minor units before comparison.
- Added a responsive dark desktop sidebar to the marketplace UI, with a mobile drawer and keyboard Escape close behaviour. Navigation entries for unfinished messaging, calling and analytics are explicitly marked planned/disabled instead of implying they are operational.
- Added truthful Services, Communications, Analytics, Trust Centre and Account Settings notices where backend capabilities are not yet implemented.
- Added repeatable source checks for browser JavaScript syntax, duplicate HTML IDs, missing local scripts and the payment precision guard.
- Replaced the global API and authentication process-local rate limiters with Redis-backed shared limits. The dependency remains for the separate delivery-code route limiter until that route is migrated to the shared store.

## Checks completed in this pass

- `node scripts/check-source.mjs` passed.
- `node --check` passed for all browser JavaScript files through the source-check script.
- Python HTML parser passed for all public HTML files.
- ZIP archive integrity is checked when packaging.

## Remaining blockers that cannot safely be fixed by guessing

1. **Initial database migration:** The repository contains only incremental migrations. A reviewed baseline migration must be generated from the exact Prisma schema using the pinned Prisma CLI and validated against an empty PostgreSQL database. Do not use a hand-written approximation or run `prisma db push` against production.
2. **Dependency/build verification:** Dependency installation timed out in the editing environment. TypeScript build, Prisma validation/client generation, `npm audit`, integration tests and runtime tests remain unverified. CI is configured to run these when dependencies can be installed.
3. **Payment provider:** No provider approval, credentials, sandbox test, settlement model, refund integration or payout integration was supplied. Live payments must remain disabled.
4. **Legal approval:** ODPC, tax, consumer, payment-regulatory and category-specific legal obligations require documented professional review. This code change cannot certify compliance.
5. **Operational security:** Staff MFA, verified email/phone, account recovery, secure evidence uploads and malware scanning, tamper-evident audit retention, managed secrets, encrypted backups, restoration drills, monitoring and independent penetration testing remain outstanding.
6. **Product scope:** Real service bookings, persistent real-time messages, voice/video calling and production analytics remain unimplemented. The UI now says so clearly.
7. **Production deployment:** No live server, database, Redis instance, DNS, TLS certificate, provider account or production logs were available for testing.

## Release rule

Do not deploy this archive as production-ready and do not enable real-money payments based solely on these changes. Run the full CI pipeline, validate migrations on a clean database, complete provider and legal approvals, and perform independent security and end-to-end testing first.
