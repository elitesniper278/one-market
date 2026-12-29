# ONE MARKET — security and compliance implementation notes

## What this starter includes
- Existing ONE MARKET HTML prototype served as the initial UI.
- TypeScript/Express API and PostgreSQL/Prisma data model; browser sessions persist in PostgreSQL, while Redis is used only as an expendable rate-limit cache.
- Argon2id password hashing, session rotation at login/registration, HttpOnly cookies, production Secure cookies.
- Request size limits, strict Zod input schemas, rate limiting, Helmet headers, restricted CORS, origin checks, non-leaking error responses.
- Role and seller-verification middleware foundations.
- Country launch gate: listings and seller submissions are blocked unless legal, privacy, tax, consumer, product-safety, logistics and payment checks are all approved.
- Order, dispute, review, complaint and audit data models.
- Commission stored as 500 basis points (5%); amounts stored in minor currency units.

## Critical work still required before production
This is a secure-minded starter, not a production-certified or penetration-tested marketplace. It does not yet implement:
1. Email verification, password reset, MFA/passkeys, account recovery, device/session management, bot mitigation and breached-password screening.
2. Admin console, granular RBAC/ABAC, approval workflow, dual control, audit-log immutability and security alerting.
3. Complete order state-transition services, expiring stock reservations, idempotency keys, transactional outbox, refunds, chargebacks, reconciliation and payout ledger. A basic single-listing order and checkout flow now exists; broader workflows remain outstanding.
4. Payment integration is a Kenya pilot using Flutterwave hosted checkout for M-Pesa and cards. It verifies successful payments server-side. Seller payouts, split settlement, delayed transfers, refunds and marketplace fund safeguarding are not implemented. Never store card data or claim escrow. Do not release funds based solely on a client event.
5. KYC/KYB, sanctions/PEP screening and ongoing seller re-verification through an approved provider; store references and outcomes, not identity document images unless strictly necessary.
6. Delivery partner integrations, tracking, proof-of-delivery, secure one-time codes (hashed, expiring, rate-limited), accessibility and lost-code exception path.
7. Privacy notices, lawful-basis and retention schedule, data subject request workflow, encryption/key management, breach response, cross-border transfer assessment and deletion/export jobs.
8. Product-safety/recall workflows, prohibited/restricted product controls, IP takedown and counter-notice, consumer terms, returns and warranty handling, tax calculation/invoicing/reporting by country.
9. Human moderation, review eligibility verification, appeals, complaint SLAs, evidence retention and fraud review.
10. Automated tests, dependency scanning, SAST, DAST, threat modelling, external penetration test, backup restore drill, disaster recovery and incident response exercise.

## Payment and commission rules
- `commissionBps=500` represents a 5% gross marketplace commission. Compute monetary amounts with integer minor units and a documented rounding rule. Never use floating-point arithmetic for money.
- Commission should apply only to eligible completed sale amounts. Refunds and cancellations require proportional commission reversal. Shipping, taxes, discounts and payment fees need explicit contractual treatment.
- Payment providers and local law determine whether delayed settlement/escrow-like flows are allowed. This code does not hold customer funds.

## Country activation rule
A country must remain disabled until all of the following have documented owner approval: payment provider capability; privacy/data protection; tax; consumer/e-commerce; product safety; seller verification/AML; logistics/customs; complaints and returns; local terms and required disclosures. Legal review is country- and business-model-specific.

## Security deployment checklist
- Use managed Postgres and Redis with TLS, private networking, least-privilege credentials and encrypted backups.
- Set production secrets in a secret manager; never commit `.env`.
- Terminate TLS at a trusted proxy; configure `APP_ORIGIN` exactly; use HTTPS only.
- Replace prototype inline JS/CSS with bundled assets and a nonce/hash-based strict CSP. Current CSP allows inline scripts/styles solely to keep the inherited prototype working.
- Add CSRF tokens to every state-changing browser form/API request. The origin check is defense-in-depth, not a complete CSRF design for all clients.
- Add MFA for staff and privileged sellers; require step-up authentication for payouts, bank changes and moderation actions.
- Add immutable, tamper-evident audit storage and alerting for privileged actions.
- Pin dependencies with a reviewed lockfile; run `npm audit`, SCA, SAST, secret scanning and container scanning in CI.
- Do not expose database, Redis, admin or metrics ports publicly.
- Run independent penetration testing before accepting real users or money.

## Run locally
1. Install Node.js 22+ and Docker.
2. Copy `.env.example` to `.env`; replace `SESSION_SECRET` with a random value of 32+ characters.
3. Run `docker compose up -d`.
4. Run `npm install`.
5. Run `npm run db:generate` then `npm run db:dev -- --name init`.
6. Run `npm run dev` and open `http://localhost:4000`.

The app is not ready to process live payments or identity documents. Keep `PAYMENT_PROVIDER=disabled` until merchant onboarding, written provider approval, sandbox testing and production deployment controls are complete. Only then set it to `flutterwave` and provide server-side credentials.


## Payments — Kenya pilot
- Hosted Flutterwave checkout is used so card details are entered on the provider's page, not ONE MARKET.
- M-Pesa and card channels must be enabled on a verified merchant account and confirmed for the business/use case.
- The server verifies every successful event against provider API data (reference, amount, currency and status); webhooks are authenticated using the configured secret hash and processed idempotently.
- This is collection only. It does not constitute escrow, trust-account safeguarding, split settlement, delayed payout or a seller disbursement service. Obtain written provider approval and Kenyan legal advice before holding or routing third-party funds.
- Do not use live credentials in development. Test sandbox flows, webhook retries, duplicate callbacks, amount mismatch, wrong currency, abandoned checkout and provider downtime before production.

## Workflow implementation boundaries
- Staff queues are role-gated to ADMIN/MODERATOR; seller actions check seller ownership; buyer actions check order ownership.
- Seller identity checks accept a verification-provider reference, not raw identity documents. Staff must verify the reference with the provider before approval. This is not a KYC integration.
- Delivery proof is currently a reference string; it is not proof authenticity verification. Use secure object storage, signed uploads, malware scanning and audit access controls in production.
- Disputes and refunds are case records and administrative decisions. They do not execute provider refunds or move money.
- Seller credits are posted only after manual provider settlement reconciliation. Payout requests are reviewed; no transfer API is connected. A paid ledger debit requires a provider transfer reference.
- Risk flags are human-reviewed records, not an automated fraud-detection engine. Suspicion must not trigger automatic guilt or irreversible account action.
- The operations console does not replace a full case-management system, dual-control approvals, immutable audit retention or MFA.


## Additional source hardening pass
- Privileged role middleware now reloads the account role and disabled status from PostgreSQL at authorization time rather than trusting a session-cached role.
- Added `/api/health/live` and dependency-aware `/api/health/ready` probes so an orchestrator can distinguish a running process from a ready database/Redis service.
- Production startup rejects non-HTTPS or malformed `APP_ORIGIN`, example session secrets, and local/example database or Redis URLs.
- Docker Compose development database and Redis ports bind to loopback only by default, reducing accidental LAN exposure.
- Added a site-wide dark palette and reduced-motion accessibility override to both public-facing pages.

These are source-level safeguards only. The project still requires dependency installation and audit, baseline migration creation/review, automated API and browser tests, CSRF token coverage for non-browser clients, MFA for staff, managed secret storage, TLS/private networking, backups, monitoring, and independent penetration testing before production use.

- External AI complaint triage is now opt-in (`COMPLAINT_AI_TRIAGE_ENABLED=true`) rather than activating merely because an API key is present. Complaint text may contain personal data; obtain appropriate privacy review and disclose the processor before enabling it.
