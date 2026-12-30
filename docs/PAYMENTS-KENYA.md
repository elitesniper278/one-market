# Kenya payment integration — M-Pesa + cards

## Provider route
No provider is selected. The Flutterwave hosted-checkout adapter is retained as an inactive technical adapter only. The default `PAYMENT_PROVIDER=disabled` blocks both order creation and checkout until a provider is selected, approved and sandbox-tested. See `PAYMENT-PROVIDER-COMPARISON-KENYA.md` for the procurement comparison.

## Required setup
1. Register ONE MARKET as a merchant with Flutterwave and complete business/KYB onboarding.
2. Ask Flutterwave in writing whether the proposed marketplace model, collection of buyer funds, commission and any seller disbursement/settlement arrangement are permitted for the account and country. Do not assume an ordinary merchant account permits marketplace custody or escrow.
3. Enable Card and M-Pesa in the merchant dashboard.
4. Create a strong random webhook secret hash in the dashboard and set the same value as `FLW_SECRET_HASH`.
5. Set `FLW_SECRET_KEY` server-side and `FLW_PAYMENT_OPTIONS=card, mpesa`. Never place the secret key in browser code or commit it to source control.
6. Register `https://YOUR_DOMAIN/api/payments/webhooks/flutterwave` as the webhook endpoint and enable payment events/retries.
7. Deploy HTTPS, PostgreSQL and Redis. Run Prisma migrations and generate the client.
8. Complete sandbox tests before requesting production activation.

## Existing Flutterwave adapter (inactive unless explicitly enabled)
- `POST /api/payments/orders`: authenticated customer creates an order from an active listing; stock is decremented transactionally and the 5% commission is calculated in integer minor units.
- `POST /api/payments/checkout`: server creates a unique provider reference and hosted checkout URL.
- `POST /api/payments/webhooks/flutterwave`: verifies the provider's `verif-hash`, acknowledges the webhook and verifies transaction details with the provider API before changing order state.
- `GET /api/payments/return`: browser return is not trusted; the server independently verifies the transaction.
- The order is marked `PAID` only after exact reference, successful status, currency and amount checks. Duplicate callbacks are handled idempotently.

## Not implemented / must not be represented as live
- Escrow, safeguarded client money, delayed settlement or payout holds.
- Vendor subaccounts, seller payouts, split settlements or automatic 5% commission transfers.
- Automatic refund submission and provider settlement reporting are now implemented for Flutterwave in `src/flutterwave-client.ts` and the admin workflow APIs. Refund completion depends on provider webhook reconciliation.\n- Seller payout transfers are still manual: beneficiary onboarding, seller bank/mobile-money details, payout API execution and transfer-status reconciliation are not enabled.
- Full buyer/seller dashboards, order history, seller messaging and fulfillment UI. A basic API-connected customer page is available at `/marketplace.html`; the legacy homepage still contains sample listings and demo order interactions.

The 5% is recorded as the marketplace commission calculation on the order; it is not deducted or transferred by the payment integration yet. Flutterwave refund submission is available only after an owner approves a refund and `PAYMENT_PROVIDER=flutterwave` plus `FLW_SECRET_KEY` are configured. The admin settlement lookup is read-only and does not trigger seller payouts. Obtain Kenyan legal advice and written provider approval before handling funds on behalf of third-party sellers.

## Sandbox test checklist
- Successful M-Pesa and card payments.
- Customer cancellation, timeout and insufficient funds.
- Invalid webhook hash and duplicate webhook delivery.
- Duplicate transaction ID and unknown transaction reference.
- Wrong amount, wrong currency and mismatched transaction reference.
- Browser return without a webhook; webhook without a browser return.
- Provider timeout/outage, database outage and webhook retry.
- Stock contention from concurrent buyers.
- Refund/chargeback workflow and reconciliation once implemented.

## Seller ledger and payout controls
The app keeps an internal ledger. A completed order does not itself create an available seller balance. Operations must reconcile the provider's actual settlement first, then use the settlement reconciliation endpoint. Sellers may request a payout against reconciled balances; staff review and execute the transfer with a separately approved provider. The app records the external transfer reference after confirmation. No funds are held in escrow by this software.


## Regulatory approval status (30 December 2026)

Paystack Payments Kenya Limited appears in CBK's 17 December 2026 authorized-PSP directory for merchant payment processing. Flutterwave was not found by name in that directory search, so its Kenyan contracting entity and any local PSP partner require written verification. Paystack's Kenya docs cover M-Pesa, subaccounts and transfers, but its split payment settlement is not a conditional escrow hold and its M-Pesa refunds may require provider support. No provider has approved ONE MARKET's marketplace funds flow yet. See `docs/KENYA-PROVIDER-LEGAL-APPROVAL-PACK.md`.
