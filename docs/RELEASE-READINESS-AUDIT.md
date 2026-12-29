# ONE MARKET — release-readiness audit

Audit target: `one-market-improved-search-refined.zip` source archive.

## Changes made in this pass
- Applied a consistent premium dark theme to the information site and marketplace application, including accessible focus styles and reduced-motion handling.
- Changed privileged role checks to reload role and disabled-account status from PostgreSQL at authorization time.
- Added liveness and dependency-aware readiness endpoints (`/api/health/live`, `/api/health/ready`).
- Added production startup guards for HTTPS `APP_ORIGIN`, non-example session secret, and non-local database/Redis endpoints.
- Restricted local Docker Compose PostgreSQL and Redis port publishing to loopback.
- Made third-party AI complaint triage explicitly opt-in, because complaint text may contain personal information.

## Checks run
- ZIP archive extracted successfully and original archive integrity listing completed.
- Node.js runtime available: v22.16.0.
- JavaScript syntax checks and HTML parsing checks are performed at packaging time (see verification summary supplied with this release).
- Dependency installation was attempted but timed out in this environment. As a result, TypeScript compilation, Prisma validation/client generation, database migration tests, and dependency audit could not be completed.

## Blockers before production
1. No reviewed initial Prisma baseline migration is included. Create it against a disposable PostgreSQL database, review the SQL, then commit it before production migration deployment.
2. Run `npm ci` from a committed lockfile, `npm audit`, SCA, SAST, secret scanning, container scanning, `npx prisma validate`, `npx prisma generate`, TypeScript build, and integration/E2E tests in CI.
3. Add comprehensive CSRF token validation for browser and any cookie-authenticated clients; the current strict same-origin request check is defense-in-depth, not a substitute for a full CSRF strategy.
4. Add staff MFA/step-up authentication, account verification and recovery, immutable/tamper-evident audit retention, alerting, bot controls, and privileged-action dual control.
5. Complete production KYC/KYB provider integration, delivery evidence storage and malware scanning, mail/SMS/WhatsApp provider contracts, refund/payout APIs, reconciliation and idempotency coverage.
6. Payment provider remains disabled by default. There is no approved escrow/safeguarding or delayed seller settlement arrangement. Do not represent this app as holding funds in escrow.
7. Configure managed PostgreSQL/Redis with TLS, private networking, least-privilege credentials, encrypted backups, restore drills, secret manager, monitoring and incident response.
8. Complete Kenya-specific legal/privacy/tax/consumer/product safety review and obtain an independent security assessment and penetration test.

## Important status
This is a source hardening and design update, not a security certification. Production readiness cannot be established from source inspection alone; live infrastructure, third-party providers, credentials, operational controls and independent testing are required.
