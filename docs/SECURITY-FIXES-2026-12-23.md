# ONE MARKET security remediation — 23 December 2026

## Implemented in source
- Added a server-side-session synchronizer CSRF token endpoint and validation middleware for all browser-originated state-changing API requests.
- Compared CSRF tokens using constant-time comparison and disabled caching on token responses.
- Added a same-origin fetch wrapper to attach CSRF tokens automatically, refreshing its cached token after authentication session rotation.
- Kept provider callbacks outside browser CSRF validation; these endpoints must continue to enforce their own provider signature/secret verification.
- Added browser JavaScript syntax validation and a high-severity dependency advisory gate to CI.
- Aligned the Compose PostgreSQL password with the local `.env.example` connection string.

## Verification performed
- `node --check` passed for every `public/js/*.js` file.
- Python HTML parsing passed for all public HTML pages; no duplicate IDs were found and all referenced local JavaScript files exist.
- Source archive integrity checked after packaging.

## Not verified / still required
- npm dependency installation timed out in this workspace. No `package-lock.json` was generated; TypeScript build, Prisma validation/client generation, `npm audit`, and runtime integration tests have not run.
- No reviewed initial Prisma baseline migration exists. Existing SQL migrations are incremental and cannot safely bootstrap an empty production database by themselves.
- CSRF changes have not been exercised in a running browser/API integration test. The browser wrapper is a defence-in-depth control, not a substitute for independent testing.
- Staff MFA/step-up authentication, account recovery and email verification, robust media upload scanning/storage, and tamper-evident audit retention still require implementation and operational configuration.
- Production payment settlement, refund and payout integrations remain disabled pending provider approval, regulatory/legal due diligence, credentials and sandbox testing.
- Managed infrastructure, secret management, encrypted backups/restore drills, monitoring/alerting, SAST/SCA/container scans, and independent penetration testing remain launch gates.

Do not deploy to production or enable payments based solely on this source update.
