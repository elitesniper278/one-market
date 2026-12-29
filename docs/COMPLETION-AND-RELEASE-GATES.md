# ONE MARKET release gates — 28 December 2026

This package includes source-level trust improvements, not a deployed production service.

## Regression checks run

- `node scripts/check-source.mjs` — passed.
- `node scripts/check-security.mjs` — passed.
- `node scripts/check-auth-security.mjs` — passed.
- `node scripts/check-trust-controls.mjs` — passed.

## Not verified in this environment

- TypeScript build and Prisma client generation: dependency installation timed out; `node_modules` is absent.
- Applying the new migration to PostgreSQL and validating rollback/restore.
- Redis/session integration tests and concurrent checkout/payout tests.
- Browser end-to-end tests, accessibility and mobile layout checks.
- Real provider KYC/KYB, inspection network, payment, refund and payout sandbox flows.
- Independent penetration test, backup restore drill, monitoring and incident response.
- Kenyan tax and legal sign-off.

## Do not launch until

1. Install dependencies and pass `npm run build` and `npx prisma validate`.
2. Apply migrations in staging, run database-backed integration tests, and rehearse backup restore.
3. Connect trusted seller verification and inspection providers.
4. Obtain written payment-provider approval for the exact marketplace collection, delayed settlement, refunds, chargebacks and seller payouts.
5. Obtain tax/legal advice on section 10(4), section 35 and the Third Schedule of Kenya's Income Tax Act as amended, including the actual tax base and withholding agent.
6. Deploy staffed complaint handling, SLA notifications/escalations and secure admin access.
7. Complete security, privacy, consumer-law and product-safety sign-off for Kenya.
8. Complete the Kenya tax framework in `docs/KENYA-TAX-COMPLIANCE-FRAMEWORK.md`: obtain written tax advice/KRA clarification, implement approved seller tax profiles, versioned transaction tax ledger, invoice/eTIMS integration, credit notes, withholding reconciliation and audit controls. Do not enable deductions or claim eTIMS compliance before the legal and technical approvals.
