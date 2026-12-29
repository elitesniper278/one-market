# Implementation and verification status

## Added in this refinement
- Seller verification-reference intake and staff approval gate.
- Staff-only seller and listing moderation queues.
- Seller order acceptance, dispatch and delivery-evidence recording.
- Buyer receipt confirmation, dispute and refund requests.
- Post-completion review submission and moderation queue.
- Complaint intake.
- Internal seller ledger, settlement reconciliation and seller payout requests.
- Staff payout approval/rejection and transfer-reference reconciliation.
- Staff risk-flag queue and human resolution workflow.
- Operations overview dashboard.
- Browser scripts moved to same-origin external JavaScript files; CSP no longer permits inline scripts.
- Payout transition guard to prevent repeated paid-ledger debits; unique order/kind ledger constraint.
- Webhook processing now returns a retryable error when verification/database processing fails.

## Checks completed in this workspace
- JavaScript syntax check: passed for all four external browser scripts.
- HTML parser check: passed; no duplicate element IDs found in the four HTML pages.
- ZIP integrity: run when packaging the release archive.

## Checks not completed
- `npm install` did not complete within the available execution window; dependencies are not installed here.
- TypeScript build, Prisma schema validation/client generation, migrations and database integration tests therefore remain unverified.
- No live provider sandbox test, browser end-to-end test, security scan or penetration test has been performed.

Do not deploy this build to production until the incomplete checks pass and the external provider/legal/security requirements in the README are satisfied.


## Additional hardening applied in this completion pass
- Payment verification now claims a live payment attempt before applying an order transition; a second valid charge against an already-paid/closed order is routed to manual review instead of silently marking the order paid again.
- Refund request amount checks now run inside a serializable database transaction and reject concurrent serialization conflicts with a retryable client response.
- Payout availability checks and payout-request creation now run inside a serializable transaction to prevent concurrent requests from reserving the same available balance.
- Dispute creation now conditionally transitions the order and handles duplicate dispute creation as a conflict.
- Dispatch and delivery updates now conditionally transition order state inside the transaction.
- Dispute and refund administrative decisions now use conditional state transitions to reduce duplicate/conflicting decisions.
- Admin queue responses convert Prisma BigInt fields to JSON-safe decimal strings, avoiding runtime JSON serialization failures.

## Still not completed or independently verified
- This workspace cannot install npm dependencies within the available execution window. TypeScript compilation, Prisma validation/client generation, migration generation/application and runtime tests remain blocked.
- No initial Prisma migration is included. Generate and review a baseline migration against a disposable PostgreSQL database before deployment; do not run an improvised schema sync against production.
- The serializable transaction changes require live PostgreSQL concurrency tests. They are defensive code changes, not proof that race conditions are eliminated.
- No production provider credentials, approved marketplace settlement product, payout/refund API credentials, identity/KYB integration, mail service, evidence storage, or operational staff accounts were supplied. Those cannot be truthfully configured or tested here.
- No legal professional or regulator can be replaced by code. Kenya and each later launch country still require formal review of payments, consumer rights, privacy, tax, product safety, advertising, platform liability and dispute handling.


## Local installation and database bootstrap
1. Install Node.js 22 or newer, Docker Desktop (or Docker Engine + Compose), and Git.
2. Copy `.env.example` to `.env`; set a unique `SESSION_SECRET` of at least 32 characters and retain `PAYMENT_PROVIDER=disabled` until provider approval and sandbox verification.
3. Start local PostgreSQL and Redis with `docker compose up -d`.
4. Run `npm install`, then `npx prisma validate` and `npx prisma generate`.
5. Create the first migration against the disposable local database using `npx prisma migrate dev --name init`; review the generated SQL and commit the `prisma/migrations` directory. Do not use `db push` as a production migration strategy.
6. Run `npm run typecheck`, `npm run build`, and `npm run dev`.
7. In CI, run `prisma migrate deploy` against a disposable database populated from committed migrations and run integration tests before deployment.

The repository does not include a generated baseline migration yet because Prisma CLI dependencies could not be installed in this execution environment. The CI workflow currently validates the schema against a disposable PostgreSQL database using `prisma db push`; it does not certify or replace reviewed production migrations.

## Kenya-first launch decisions applied (22 December 2026)
- Kenya (`KE`) is the only enabled launch market in public marketplace endpoints; seller applications and listings for other countries are rejected server-side. Listings must use KES.
- Marketplace configuration endpoint exposes the launch country and whether a support email is configured; it never invents an email address.
- `SUPPORT_EMAIL` is blank in `.env.example`. The marketplace explains that complaints are recorded for staff review but email notifications are not configured.
- Payment provider remains unselected and disabled by default. The Flutterwave adapter is retained only as an inactive adapter pending a procurement decision. Order creation now fails before stock reservation while payments are disabled, preventing abandoned unpaid orders from tying up inventory.
- Added `docs/PAYMENT-PROVIDER-COMPARISON-KENYA.md` with public-documentation comparison and regulatory/commercial due-diligence questions. eConfirm is a functional candidate for escrow-style M-Pesa flow, but its Kenyan authorization/regulated-partner status remains unverified and must be established before use.
- No email delivery, provider account, credentials, KYC integration, escrow, live settlement or payouts were activated by this change.

## Producer-direct trade safeguards (added 2026-12-22)

- Listings now support a minimum order quantity (MOQ), order multiple and unit label. Checkout validates MOQ/order multiples and available stock; quantities can exceed the former 20-unit cap (up to 1,000,000, subject to listing stock).
- Listing records can describe grade standard, quality description/tolerance, sample availability, fulfilment responsibility, delivery terms, cold-chain requirement, estimated lead time, seasonal availability, next available date, supply reliability notes and last stock-confirmed timestamp.
- Marketplace cards display these producer-supplied fields and a buyer can submit a structured supplier enquiry with requested quantity and delivery location. Sellers can review enquiries and respond with a quote, unavailability or clarification.
- Buyers are told to wait for seller confirmation of current stock, quality and transport quote before paying. The enquiry itself is not an order, contract, inspection certificate or delivery booking.
- These controls improve disclosure and buyer/seller coordination but do not guarantee grade, independently inspect goods, arrange freight, provide cold-chain capacity, predict harvests, or ensure producers keep inventory current. Producer statements are unverified unless a separate inspection/verification service is integrated. Carrier, insurance, customs and freight integrations remain future work.
- Seller enquiry notifications are currently visible in the seller workspace when manually loaded; push/SMS/email notifications and offline/USSD producer workflows are not integrated.
- A reviewed Prisma migration and live database test are still required before deploying the schema changes.

## Bulk procurement and supplier quotation workflow

- Buyers can select 2–10 active Kenya listings from distinct sellers and send a common RFQ with quantity, delivery location, preferred date and specifications.
- Each supplier receives a separate enquiry record under a shared request-group identifier and can respond with a structured KES quote: unit price, transport, packaging, other costs, grade, quality notes, transport mode, delivery estimate, validity and terms.
- Buyer comparison groups supplier responses and calculates the quoted total as quantity × unit price + transport + packaging + other costs. The interface displays the components and quality/delivery details side by side.
- Buyers can select one valid quote; competing requests in that RFQ group are marked not selected. Selection is not an order, contract, freight booking, payment or escrow. Final terms still need confirmation and the payment provider remains unselected/disabled.
- New seller listing form exposes MOQ, order multiples, unit, grade, quality, fulfilment, lead time, delivery terms and cold-chain/sample flags.
- Database change: apply `prisma/migrations/20261222170000_bulk_procurement_quotes/migration.sql` via the normal reviewed deployment migration process, then regenerate Prisma Client.
- Known limitations: no live supplier notifications, supplier response deadlines/reminders, automated freight quotes, independent quality inspection, quote negotiation thread, multi-line basket RFQ, quote PDF/signature, inventory reservation, or conversion of selected quote into a paid order. Amounts are buyer/seller-entered and not independently verified. A quote's total is comparable only when suppliers include all applicable charges and quote the same specification and delivery point.

**Database deployment caveat:** this repository did not previously contain a complete baseline migration for the existing application tables. The new SQL file above is an incremental migration and assumes those existing tables (including `SupplierInquiry`) already exist. For a brand-new database, generate and review a complete baseline migration from the full Prisma schema before running `prisma migrate deploy`; do not apply this incremental migration to an empty database.

## Producer service integrations and operational controls (December 2026)

This build adds workflow records and API foundations for the previously missing producer services:

- **Independent quality inspection:** buyers can request an inspection against an active listing (optionally tied to an order). Admin/moderator users can assign an inspector, schedule the visit and record a pass/fail report reference and findings. This is an inspection case-management workflow only; no accredited inspection company is contracted or automatically dispatched. Inspector identity, accreditation, independence, report authenticity and liability must be verified operationally.
- **Freight and cold-chain:** buyers can create freight requests tied to a supplier enquiry or listing. Admin/moderator users can record carrier, vehicle, quote, booking status, tracking reference and delivery evidence. Temperature requirements can be captured. No freight marketplace API, carrier capacity, reefer vehicle, temperature telemetry or insurance is integrated; a `BOOKED` status must only be set after external carrier confirmation.
- **SMS/WhatsApp:** sellers can register a phone number and opt in. Bulk RFQs create notification-outbox records for opted-in sellers. Outbox records are queued only. Provider credentials, approved sender/template registration, consent handling, dispatch worker, delivery receipts and retry/dead-letter operations are not configured. Do not claim a message was sent from a queued record.
- **USSD:** a provider-neutral callback endpoint is protected by `USSD_CALLBACK_SECRET` and stores short-lived sessions. A phone number linked to a verified seller profile can view a count of open enquiries and a small read-only listing stock summary. Account linking, PIN-based authentication, quote submission, stock changes and aggregator integration are not implemented. Never expose or change sensitive account data through an unverified phone number.
- **Supply availability:** sellers can submit dated stock confirmations; the listing stock and last-confirmed timestamp are updated, and history is retained. These are seller declarations, not guarantees, independent verification, reservation, or automated replenishment forecasts. Checkout still needs transactional stock reservation and expiry handling.

New routes are mounted under `/api/producer-services`. New database models and migration are in `prisma/migrations/20261222183000_producer_services`. Apply migrations only after reviewing and backing up the target database. Provider integrations require procurement, legal/privacy review, contracts, credentials and sandbox testing before activation.


## Messaging, USSD and supply-assurance implementation (2026-12-22)

- Added an Africa's Talking SMS REST adapter. Configure `SMS_PROVIDER=africas_talking`, `AT_USERNAME`, `AT_API_KEY`, and an approved `AT_SENDER_ID`; a background worker dispatches queued messages every 30 seconds (the admin dispatch endpoint is also available). Provider acceptance is recorded as SENT; delivery/read receipts are not inferred.
- Added a provider-neutral WhatsApp Business gateway adapter. Sellers select SMS or WhatsApp as their preferred channel in the seller contact settings API. Configure `WHATSAPP_PROVIDER=http`, `WHATSAPP_API_URL`, and `WHATSAPP_API_TOKEN` only for a contracted endpoint that accepts `{to,message}`. Obtain approved WhatsApp templates/opt-in and test provider response mapping before production. This is not an activated WhatsApp provider account.
- Added a multi-step USSD seller flow for open RFQs, basic price + delivery-day quotation submission, listing stock updates and availability confirmation. The callback accepts form-encoded requests and uses a configured `USSD_CALLBACK_SECRET` supplied as `x-ussd-secret` or query `token`; register the callback URL and USSD service with the aggregator. Full quote details (quality, packaging, transport) still require the web seller workspace.
- Added temporary supply reservations against live RFQs. Reservation requires a seller stock confirmation no older than 48 hours, decrements available stock atomically, and expires after 1–72 hours. Sellers can release reservations. A background worker expires reservations every 60 seconds; the admin expiry endpoint is also available.
- These measures increase supply confidence; they do not guarantee harvest, production, delivery, quality or carrier performance. A stronger assurance programme needs verified suppliers, independent inspection, contracted backup suppliers, buyer remedies and (where lawful) performance security.
- Provider credentials, sender approval, WhatsApp templates, USSD shortcode allocation, live callback registration, scheduled jobs, migrations, generated Prisma client, full build and sandbox/live end-to-end tests remain deployment tasks. Never enable production delivery until provider-specific contracts and webhook authentication are verified.

## Marketplace discovery refinement (2026-12-22)
- Added public discovery search tabs for products, verified business companies and brands.
- Product search supports text, category, KES price bounds and stock availability; it returns only active Kenya listings.
- Company search exposes only business sellers with VERIFIED_BUSINESS or TRUSTED status and only public display names plus active Kenya listing counts.
- Brand names can now be entered on new listings and are indexed for brand discovery. Existing listings remain unbranded until sellers update them; no brand ownership or trademark verification is implied.
- Search endpoint remains subject to the same full Kenya country gate as the active marketplace. It returns no results until the market gate is approved.
- Added migration `20261222233000_marketplace_search` for the optional Listing.brandName field and index.
- County filtering, full company profile pages, review aggregation, recent-search suggestions, pagination, and search analytics remain outstanding because the current schema does not store seller county or a public company profile model. These are not represented as implemented.
- This source update has JavaScript syntax and HTML parsing checks only. Prisma validation, TypeScript compilation, migration application, API/database tests and browser E2E remain unverified because npm dependency installation timed out. Do not deploy until those checks pass.


## Additional browser request hardening (23 December 2026)
- Added session-bound synchronizer CSRF tokens at `/api/security/csrf`; mutating browser API requests must provide `X-CSRF-Token`. Tokens are stored in the server-side session, returned with `Cache-Control: no-store`, and compared with constant-time byte comparison. Provider callbacks remain separately authenticated and are exempt from browser CSRF tokens.
- Added a same-origin browser fetch wrapper that obtains and attaches the token for API mutations and refreshes its cached token after login, registration and logout session changes.
- Added CI checks for browser JavaScript syntax and high/critical dependency advisories.
- Aligned the local Compose PostgreSQL password with `.env.example` so the documented local database URL works with the Compose service.
- Verification in this workspace: all browser JavaScript files pass `node --check`; full application build and dependency audit remain unverified because npm dependency installation timed out.


## Trust and seller-protection additions — 2026-12-28

- High-value product checkout now fails closed unless the buyer has a passed, recent independent inspection for that listing. Default threshold is KES 50,000 per unit and can be changed with `HIGH_VALUE_INSPECTION_THRESHOLD_KES`; inspection-provider capacity is not guaranteed.
- Complaints now receive 24-hour first-response and 72-hour resolution targets, support customer/staff message threads, and expose overdue SLA flags to staff. These are operational targets; notifications/escalation automation still requires deployment and support staffing.
- Seller payout requests now store and expose an estimated business-day payout date. This is an estimate only and must not be represented as a provider guarantee.
- Seller identity approval remains fail-closed until a trusted identity/business verification provider has returned verified evidence.
- Kenya tax handling remains deliberately disabled pending written advice on the correct taxpayer, tax base, collection agent and remittance duties. See `KENYA-TAX-IMPLEMENTATION-NOTE.md`; do not assume a 5% withholding from seller gross proceeds.
- New Prisma migration: `20261228150000_trust_payout_sla`. It has not been applied to a live database in this environment.

## Kenya tax-compliance guardrails — 28 December 2026

- Added `docs/KENYA-TAX-COMPLIANCE-FRAMEWORK.md` covering seller tax profiles, transaction classification, VAT/eTIMS readiness, withholding, refunds/credit notes, payout reconciliation, record security and finance/admin controls.
- Existing `CountryGate.taxReviewed` remains a mandatory fail-closed launch gate for checkout and marketplace endpoints.
- No blanket 5% seller tax deduction, tax remittance, or live eTIMS integration has been activated. The 5% marketplace commission remains separate from tax.
- Kenyan tax advice and KRA clarification are still required before tax calculation/withholding is enabled for the actual ONE MARKET contracts and payment flow.
- Added `npm run check:tax` source guardrail check.
