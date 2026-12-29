# Remediation notes — 28 December 2026

## Changes made in this source update
- Login throttling is no longer eight attempts per IP. It now applies a 15-attempt/15-minute per-account limit plus a 40-attempt/15-minute network limit; Redis remains required and the limiter fails closed if Redis is unavailable. This reduces shared mobile-carrier NAT lockouts but is not a substitute for verified email/phone, MFA or account recovery.
- `TRUST_PROXY_HOPS` was already read and validated in `src/server.ts` in the supplied source. The setting is bounded to 0–3 and applied with Express `trust proxy`; this update adds a regression check. Operators must set it to the actual trusted ingress hop count and must not trust arbitrary client-supplied forwarded headers.
- Delivery-code controls are placed inside each order card in the marketplace workspace; the standalone `/delivery.html` is no longer needed for the buyer/seller flow. Codes remain six digits in this source, with a five-attempt/hour per-user/order limiter. Six digits are retained rather than reducing entropy to four digits.
- Owner operations now display complaint items with Reply and Resolve concern controls. Review publish/reject controls already existed and remain visible.
- A no-payment pilot order-request endpoint is added. It only works after Kenya's non-payment legal, privacy, tax, product-safety and logistics gates are approved. It takes no money, does not invoke payment checkout, and has no escrow, payment protection, platform refund or guaranteed delivery. The seller can accept a request; seller and buyer must agree payment/delivery separately under approved pilot terms.

## Important unresolved release blockers
1. The initial Prisma baseline migration is still missing. Existing dated migrations are incremental and cannot initialize a clean database by themselves. Do not deploy or run `prisma migrate deploy` on a new database until the baseline migration has been generated from the complete Prisma schema and validated against PostgreSQL.
2. `package-lock.json` is still missing. Attempted lockfile generation could not reach the npm registry, and the local npm cache did not contain the dependencies. A fabricated or root-only lockfile would not be reproducible and has deliberately not been added. Generate it with `npm install --package-lock-only` in a network-enabled, trusted environment, then run `npm ci`.
3. The source has not been typechecked or built after these edits. Prisma client generation and DB integration tests are also pending.
4. Pilot seller commission collection is not automated. Treat the 5% commission as a disclosed contractual amount and use a documented monthly invoice/manual reconciliation process only after accountant/legal approval; do not claim it is collected by the software.
5. Delivery area pricing, account deletion, verified email/SMS, password reset, order notifications and Swahili translations remain future work. Do not present them as live.

## Operational and legal policy decisions still required
Publish a seller agreement and buyer terms allocating responsibility for packaging, title/risk transfer, product conformity, damage, late/failed delivery, returns, recalls, prohibited products, carrier liability and dispute evidence. Mandatory Kenyan consumer and product-safety law overrides contract wording.
