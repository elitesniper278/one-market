# ONE MARKET — integrated marketplace development build

This package integrates the ONE MARKET storefront, Kenya M-Pesa/card checkout foundation, seller operations, delivery workflow, reviews, complaints, dispute/refund queues, seller ledger and controlled payout-review workflow.

**This is not production-ready or certified secure. Zero-risk security is impossible.** It is a development foundation. The real payment provider, identity provider, payout rails, mail delivery, evidence storage, admin provisioning, and legal approvals must be configured and independently tested before launch.

## Stack
- Node.js 22+, TypeScript, Express 5
- PostgreSQL + Prisma
- PostgreSQL-backed browser sessions; Redis is an expendable rate-limit cache
- Argon2id password hashing, Helmet, Zod validation, rate limiting

## Local setup
```bash
cp .env.example .env
# Generate a unique SESSION_SECRET (at least 32 random bytes) and keep it private.
docker compose up -d
npm install
npm run db:generate
npm run db:dev -- --name init
npm run dev
```
- Information site: `http://localhost:4000/`
- Customer/seller workspace: `http://localhost:4000/marketplace.html`
- Operations console: `http://localhost:4000/admin.html` (ADMIN/MODERATOR role required)
- API health: `GET /api/health`

## Integrated workflows
### Marketplace and payments
- Public listings only from an approved country gate.
- Seller application and verification-provider reference submission. The app does not store identity-document images or raw identity numbers.
- Listing moderation before publication.
- Kenya KES payment integration foundation; no provider is currently selected and live order creation/checkout is blocked until selection and approval.
- 5% commission calculation stored against the order.

### Seller and buyer order operations
- Seller accepts a paid order, records dispatch/carrier/tracking reference, and records delivery evidence reference.
- Buyer confirms receipt, opens a dispute, requests a refund, and submits a review after completion.
- Reviews enter moderation before publication.
- Complaints are recorded for staff handling.

### Operations console
- Seller verification approval/rejection (approval requires a provider reference and staff note; staff must actually verify the reference externally).
- Listing moderation.
- Dispute resolution decisions.
- Refund approval/rejection.
- Settlement reconciliation into the internal seller ledger (only after operations independently confirms provider settlement).
- Seller payout requests, approval/rejection and marking paid only with a provider transfer reference.
- Risk flags and review moderation.

## Admin provisioning — critical
There is intentionally no public admin-registration endpoint. After the first trusted user registers, provision an admin role through a secure, audited database operator process, for example in a controlled SQL session:
```sql
UPDATE "User" SET role = 'ADMIN' WHERE email = 'YOUR_VERIFIED_ADMIN_EMAIL';
```
Do not expose database credentials, use a shared admin account, or promote users based only on a browser request. Use MFA/SSO and least-privilege admin roles before production.

## Current operational status (29 December 2026)

- Public demo: https://one-market-kenya-demo-20261229.onrender.com
- Build and configured source/security checks have passed in the latest recorded CI run. Live readiness and PostgreSQL session persistence smoke tests have passed.
- Live smoke tests do not create customer/seller accounts or exercise a real authenticated purchase, payment, delivery, refund or admin decision. Those require dedicated test accounts and provider sandbox access.
- Payments remain disabled. The code contains an inactive Flutterwave hosted-checkout adapter for M-Pesa/card channels; it is not a native Safaricom Daraja integration, and neither M-Pesa nor cards have passed a live sandbox test.
- Browser sessions persist in PostgreSQL. Redis is used for rate-limit counters only; those counters can reset when the free cache restarts.
- Seller/order/dispute/admin APIs and inspection/freight/notification/USSD workflow foundations exist, but real partner execution is not enabled. SMS needs Africa's Talking credentials; WhatsApp needs a contracted Business API gateway; freight and inspections need real partners; USSD needs a carrier/aggregator connection and secured callback configuration.
- Render is on the free plan and may sleep after inactivity. Always-on service requires a paid plan; no paid resources have been created.
- Kenya country gate and legal/payment approvals remain closed. Do not accept real orders or money until approvals, independent security review and full end-to-end tests are complete.

## Payment and payout limitations
- Configure `PAYMENT_PROVIDER=flutterwave`, `FLW_SECRET_KEY`, and `FLW_SECRET_HASH` only after the merchant account and payment channels are approved. Never put secret keys in browser code.
- Register `/api/payments/webhooks/flutterwave` with the provider. Test retries, duplicate events, mismatched amounts, refunds and chargebacks in the provider sandbox.
- Checkout success is not proof of provider settlement. Admin settlement reconciliation is a separate, documented action.
- The seller ledger is an internal accounting record, not a wallet or bank balance.
- Payout requests do not send money. Approval means operations may initiate a transfer using an approved provider outside this app. Mark paid only after provider confirmation and a reference.
- No escrow, delayed settlement, split settlement, automated refunds or automatic seller payouts are implemented. Do not advertise them.
- Refund/payout requests are protected by serializable database transactions in this build, but concurrency behavior must still be tested against PostgreSQL before production.
- A valid second payment received after an order has already transitioned is marked for manual review; operations must reconcile/refund it with the provider. This path requires sandbox testing.

## Required before production
1. Complete Prisma migration and run integration tests against disposable PostgreSQL/Redis.
2. Complete a production CSP review (scripts are now external and inline script execution is blocked; inline styling remains in the prototype).
3. Implement MFA, verified-email flow, account recovery, admin session re-authentication, and a formal admin provisioning process.
4. Integrate a licensed identity/KYB provider and verify references server-to-server; store only necessary evidence with access controls and retention rules.
5. Integrate payment-provider-approved marketplace settlement, refund, chargeback and payout APIs; reconcile provider webhooks and statements.
6. Add encrypted evidence/object storage, malware scanning, case management, notifications, audit retention and staff permission separation.
7. Add automated tests, dependency scanning, SAST/DAST, independent penetration test, backups/restore drill, monitoring and incident response.
8. Obtain Kenya legal, tax, data-protection and payment-provider approval before accepting live transactions. Enable other countries only after separate legal and operational sign-off.

See `docs/SECURITY-AND-COMPLIANCE.md` and `docs/PAYMENTS-KENYA.md`.


## Local development installation
Requirements: Node.js 22+, npm, and Docker Compose.

```bash
cp .env.example .env
# Set a unique SESSION_SECRET (at least 32 characters).
docker compose up -d
npm install
npx prisma validate
npx prisma generate
npx prisma migrate dev --name init
npm run typecheck
npm run build
npm run dev
```

Keep `PAYMENT_PROVIDER=disabled` until your payment merchant account and the exact marketplace settlement/refund/payout capabilities have been approved and tested. Commit the reviewed `prisma/migrations` folder before deploying. Production deployments must use `npx prisma migrate deploy`, not `prisma db push`.

## Kenya-first launch configuration
- Only Kenya (`KE`) / KES is enabled in public listing, seller-application and listing-creation APIs. Other countries are rejected server-side even if a country-gate row exists.
- Support email is intentionally unset. Set `SUPPORT_EMAIL` only after creating and monitoring a real support mailbox. Complaints are stored in the database for staff review; this build does not send email notifications.
- Payment provider is intentionally unselected: keep `PAYMENT_PROVIDER=disabled`. See `docs/PAYMENT-PROVIDER-COMPARISON-KENYA.md` before choosing a provider. The Flutterwave adapter remains inactive and is not a selected production provider.

### Producer-direct trade controls

Listings support MOQ/order increments, unit labels, producer-declared grade and tolerance, sample availability, delivery responsibility and terms, cold-chain flags, lead times, seasonal availability and last stock-confirmed timestamps. Buyers can submit supplier enquiries to clarify quantity, grade, packing, transport and availability before ordering. Sellers review/respond from the Supplier enquiries section of the marketplace workspace. These are disclosure and coordination tools, not independent quality certification, freight booking, cold-chain provision or guaranteed supply. Integrate and contract with inspection, logistics and producer notification partners before making those claims.

### Bulk procurement and supplier quotes
Buyers can invite 2–10 distinct suppliers in one RFQ and compare structured quotes for KES unit price, transport, packaging, other charges, grade/quality, transport mode and delivery lead time. Supplier listing forms expose MOQ, order multiples, grade, quality, fulfilment and cold-chain fields. Selecting a quote is a pre-contract supplier selection only; it does not create a paid order or activate payment protection. Apply the SQL migration in `prisma/migrations/20261222170000_bulk_procurement_quotes/` and regenerate Prisma Client before deploying this update.

### Producer operations (inspection, freight, notifications, USSD and supply)

The application now has case records and API endpoints for buyer-requested quality inspections, freight/cold-chain requests, supplier availability confirmations, an SMS/WhatsApp notification outbox and a secured provider-neutral USSD callback. These are workflow foundations, not proof that an inspector/carrier/provider has been contracted or that a message or booking has completed. See `docs/IMPLEMENTATION-STATUS.md` for exact operational boundaries and setup requirements. Set `USSD_CALLBACK_SECRET` before exposing the USSD callback; leave SMS/WhatsApp provider settings disabled until sender approval, opt-in, provider credentials and a dispatch worker are in place.


### Messaging, USSD and supply assurance

See `docs/IMPLEMENTATION-STATUS.md` for the provider setup. SMS supports an Africa's Talking REST adapter; WhatsApp uses a configurable Business API gateway contract. USSD supports basic RFQ quotes and stock updates. Supply reservations temporarily hold seller-declared stock against a buyer request; they are not an unconditional supply guarantee. Configure the notification dispatcher and reservation-expiry scheduler before launch.
