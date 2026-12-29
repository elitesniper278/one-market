# ONE MARKET — implementation and verification status

Last reconciled: 29 December 2026

This document supersedes earlier status notes describing the build as uncompiled or missing database migrations. Those notes predate the latest deployment.

## Verified in the current demo

- Deployed on Render: https://one-market-kenya-demo-20261229.onrender.com
- Latest recorded GitHub Actions build/check run passed.
- Live readiness confirms PostgreSQL and Redis availability.
- PostgreSQL-backed session persistence was tested across separate HTTP requests.
- Live smoke test confirms the public site/config responds and protected seller, listing, order, delivery-code and admin endpoints reject unauthenticated requests.
- Prisma Session migration was applied and the table was verified in Neon.
- Redis is an expendable rate-limit cache only; browser sessions are stored in PostgreSQL.

These checks do not constitute a full authenticated browser E2E test, penetration test or payment certification.

## Remaining launch matrix

| Area | Current implementation | What is still required |
|---|---|---|
| M-Pesa | Disabled. Inactive Flutterwave hosted-checkout adapter can expose M-Pesa as a channel; no native Safaricom Daraja integration. | Select/approve a provider for the marketplace model, obtain sandbox credentials, configure or implement the selected flow, test callbacks/retries/reconciliation, then obtain production approval. |
| Cards | Disabled. Flutterwave hosted-checkout adapter exists but is inactive. | Merchant approval, sandbox credentials, channel activation and full test suite. |
| Customer/seller workflows | Registration/login and seller/listing/order/delivery/dispute/refund/review APIs exist. | Dedicated test accounts and authenticated browser E2E covering signup, seller application, moderation, listing, purchase/pilot, fulfilment, dispute and admin decisions. |
| SMS | Africa's Talking adapter and notification outbox/worker exist. Disabled without credentials. | Account/sender approval, credentials, opt-in evidence, delivery and retry tests. |
| WhatsApp | Configurable HTTP Business API gateway adapter and outbox exist. Disabled. | Contracted/approved WhatsApp Business provider, templates, opt-in, credentials and delivery tests. |
| Freight/cold chain | Request and status-tracking records/APIs exist; provider is manual. | Carrier contracts/API, quote and booking integration, tracking, proof-of-delivery and cold-chain evidence. |
| Independent inspection | Request, assignment and result-recording workflow exists. | Contract independent inspectors, verify credentials, agree coverage and test report/evidence handling. |
| USSD | Provider-neutral callback and basic producer menu/workflow exist. | USSD aggregator/operator service, shortcode, callback secret, integration and handset/network tests. |
| Admin/disputes | Admin/moderator queues, moderation, complaints, dispute/refund and payout-review APIs exist. | Provision trusted staff accounts securely; test role boundaries, dual-control money decisions, evidence, audit trails and full UI workflows. |
| Legal/regulatory | Kenya country gate remains closed pending approvals. | Qualified Kenyan legal/tax/privacy/payment review and written provider/regulatory confirmation. Code cannot grant approval. |
| 24/7 hosting | Current Render web service is on the free plan and sleeps after inactivity. | Paid always-on hosting. No paid resources have been provisioned. |

## Safety and launch restrictions

- Keep `PAYMENT_PROVIDER=disabled` until the selected provider and exact marketplace collection/settlement/refund/payout model are approved and sandbox-tested.
- No escrow, safeguarded customer funds, delayed settlement, automatic refunds, split settlement or automatic seller payouts are implemented. The seller ledger is an internal accounting record, not a wallet or bank balance.
- The no-payment pilot order path is not payment protection and must not be described as escrow or a paid transaction.
- Keep the Kenya `CountryGate` closed until documented payment, privacy, tax, consumer, product-safety and logistics approvals are complete.
- Never put API keys, passwords, database URLs or webhook secrets in chat or source control. Configure credentials only in the provider's secret/environment settings.
- Do not purchase or provision paid services without explicit user approval.

## Next implementation sequence

1. Complete authenticated E2E testing in a dedicated test environment using test accounts.
2. Select a provider whose marketplace collection/settlement/refund/payout model is confirmed in writing; configure sandbox payment/card channels and test webhooks, duplicate events, mismatched amounts, timeouts and reconciliation.
3. Activate notification channels only after provider account, sender/template approval and opt-in are in place.
4. Connect contracted inspection and freight partners; validate evidence and failure paths.
5. Connect a USSD aggregator and test the complete handset flow.
6. Complete external Kenyan legal/compliance review, independent penetration test, backup/restore drill and incident-response readiness.
7. Only then consider paid always-on hosting and production launch.

## Known limitations

The demo is useful for continued development and demonstrations. It is not certified secure, not a production marketplace, and must not accept real customer funds.