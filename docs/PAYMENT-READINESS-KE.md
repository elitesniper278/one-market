# ONE MARKET — Kenya payment-provider readiness

**Review date:** 30 December 2026  
**Decision state:** Research complete; production provider selection and live collections remain disabled.

## Executive recommendation

**Regulatory screening update (30 December 2026):** Paystack Payments Kenya Limited appears in CBK's 17 December 2026 authorized-PSP directory with a merchant payment-processing scope. Flutterwave was not found by name in that current directory search; obtain its local contracting-entity/PSP-partner evidence before selection. Paystack is therefore the first provider to approach for written marketplace onboarding and 72-hour hold feasibility, while Flutterwave remains a secondary technical candidate.

Keep `PAYMENT_PROVIDER=disabled` until the business has completed merchant onboarding, KYC, provider approval, the refund/chargeback agreement, and sandbox-to-production certification.

For a Kenya marketplace that needs M-Pesa and cards, **Paystack Payments Kenya Limited is the first provider to approach for approval** because it is listed in CBK's 17 December 2026 directory and its Kenya docs describe M-Pesa, subaccounts, split payments and transfers. However, its M-Pesa refund guidance is support-assisted, and split payments settle when the payment settles; neither proves a 72-hour conditional hold. Flutterwave remains a technical candidate with a refund and settlement adapter in the code, but its Kenyan contracting entity and regulatory arrangement must be confirmed in writing. Neither provider is approved for ONE MARKET yet.

Keep **Safaricom Daraja as a direct M-Pesa alternative or later specialist integration**. STK Push can collect into a merchant shortcode, but it does not by itself provide multi-vendor settlement, delayed release, or a complete marketplace refund/payout lifecycle. B2C disbursement needs a separate approved disbursement arrangement.

### Contract risk requiring written clearance

Paystack's Kenya Merchant Services Agreement includes a card-payments clause restricting merchants from acting as a payment service provider or providing payment aggregation services. Ask Paystack in writing whether ONE MARKET's multi-seller model and any subaccount/split-settlement flow are permitted for card transactions. This is a material contract question, not a blanket conclusion that Paystack cannot serve any marketplace. See https://paystack.com/ke/terms.

## Provider comparison

| Capability | Paystack Kenya | Flutterwave Kenya | Safaricom Daraja |
|---|---|---|---|
| Customer collection | Kenya docs describe M-Pesa STK Push; card channel availability must be confirmed for the approved merchant profile | Cards and mobile money documented for Kenyan merchants | M-Pesa STK Push / Lipa na M-Pesa Online |
| Marketplace vendor split | Subaccounts and split payments documented; seller share settles when the transaction settles | Split payments to configured subaccounts documented | No marketplace split/custody feature established in the current STK Push integration |
| Refunds | Kenya M-Pesa refund guidance is support-assisted; confirm card refund and SLA in writing | Refund API; partial refunds require dashboard enablement; final status must be reconciled | Reversal/disbursement processes are separate; B2C reversals are not an automatic refund API |
| Seller payout | Bank and mobile-money transfer recipients documented; account verification and approval apply | Bank and mobile-money transfers documented; fees and eligibility apply | B2C disbursement is a separate product requiring an approved B2C short code/account and utility balance |
| Delayed seller release / escrow | No documented 72-hour delivery-triggered hold in ordinary split payments | No evidence ordinary split payments provide a configurable 3-day conditional hold | Not provided by STK Push |
| Current ONE MARKET code | No Paystack adapter; approval and integration still required | Refund initiation, refund lookup, webhook reconciliation and read-only settlement listing adapter implemented; inactive without credentials | Sandbox STK Push client and callback groundwork; no production credentials or completed live certification |

## Published Flutterwave Kenya costs to model

The public Kenya pricing page currently lists:
- Local cards: **3.2%** per transaction.
- Local wallets/mobile money: **2.9%** per transaction.
- Bank or mobile-money transfers: **KES 100** per transfer.
- Prices exclude VAT and other applicable taxes.

With ONE MARKET's target **5%** platform fee, the indicative gross remainder before tax, refunds, chargebacks, settlement/transfer fees, support, fraud losses and operating costs is only about **1.8% for local cards** and **2.1% for mobile money**. Model the KES 100 transfer cost separately; it can materially affect small seller payouts. Obtain a written commercial quote before final pricing.

## Refund and dispute implications

### Flutterwave
- The refund endpoint uses the original transaction ID.
- Partial refunds must first be enabled in the merchant dashboard.
- A refund API response marked `completed` can mean initiated and pending disbursement; it is not proof the customer has received the funds.
- The provider documents different completion windows by payment rail. ONE MARKET must retain the provider refund reference and reconcile final status before marking a customer refund as paid.
- The merchant remains responsible for merchant vetting and chargeback/dispute handling under the provider agreement.

### Daraja
- STK Push callbacks are asynchronous. A successful initiation response is not proof of payment.
- Use the callback plus transaction-status/reconciliation process; never trust the browser redirect.
- The current Daraja client is sandbox-only by design.
- Safaricom's B2C documentation requires a B2C disbursement account/short code for production bulk disbursement. Its FAQ states B2C reversals are not supported through the API and must be handled manually through the M-Pesa portal. This makes automated marketplace refunds and seller payouts more operationally difficult.

## Legal and funds-flow guardrails

- Kenya's National Payment System Act 2011 contains an authorization requirement for persons conducting payment-service-provider business. Do not have ONE MARKET receive, store, pool, or transmit customer money as though it were a wallet or escrow service without Kenyan legal advice and the necessary regulated arrangement.
- Use a provider-approved marketplace/subaccount/settlement arrangement or another appropriately licensed trust/safeguarding structure. Confirm in writing who is the merchant of record, who holds funds, who bears chargebacks, how disputes pause settlement, and how refunds are funded.
- The National Payment System Bill 2026 is a legislative proposal and must not be treated as enacted law without checking its current status. Ask Kenyan payments counsel to review the applicable Act, Regulations, CBK directions, consumer protection, data protection, tax and marketplace terms.
- Do not describe ordinary split settlement as escrow or promise that payment is held for exactly 3 days unless the provider contract and technical product explicitly support that rule.

## ONE MARKET technical readiness checklist

### Already present in source
- Integer minor-unit amount calculations.
- Buyer ownership check before checkout.
- Server-side Flutterwave transaction verification against exact transaction reference, currency and amount.
- Daraja callback token and source-IP allowlist checks, checkout-ID lookup, exact KES amount and receipt validation.
- Idempotent order transition gate for payment success.
- Provider-neutral refund requests, approval/rejection, and manual provider-reference reconciliation.
- Live payment feature gate and Kenya country/legal approval flags.

### Must be completed before live payment activation
1. Select a provider and obtain written approval for the marketplace model and all intended collection/payout flows.
2. Complete business KYC, beneficial-owner checks, settlement-account approval, vendor/subaccount KYC and provider contracts.
3. Obtain production keys and configure them only in the hosting secret manager.
4. Complete provider sandbox tests for successful, failed, pending, duplicate, mismatched amount/currency, delayed callback, missing callback, timeout, refund, partial refund and chargeback scenarios.
5. Implement and test provider refund initiation and final-status reconciliation; do not mark a refund successful from an initiation response.
6. Define seller settlement and dispute-hold mechanics with the provider. The 72-hour order completion worker currently changes order workflow status only; it does not release funds.
7. Reconcile provider settlements against payment attempts, refunds, fees, chargebacks and seller ledger entries.
8. Complete Kenyan legal, tax, consumer-protection, privacy and operational approval; then enable the relevant `CountryGate` flags.
9. Run separate buyer/seller end-to-end tests in a dedicated test environment and complete a controlled production pilot with low transaction limits and daily reconciliation.


## Kenya tax clarification — do not hard-code a 5% deduction

The Income Tax Act 2026 consolidation defines a digital marketplace and includes section 10(4) for owner/operators who make or facilitate payments relating to property or services. Its Fourth Schedule shows a 5% resident withholding rate and a 20% non-resident rate for income deemed to accrue from a digital marketplace; the consolidated document also notes outstanding 2026 amendments. This is not the same as ONE MARKET's 5% platform commission and must not be automatically deducted from every seller sale. Obtain written Kenyan tax advice/KRA clarification on the applicable taxpayer, withholding agent and tax base before configuring accounting or seller payouts.

## Current configuration

- Keep `PAYMENT_PROVIDER=disabled`.
- Daraja environment remains sandbox.
- No production credentials, provider approvals, vendor subaccounts or contracted escrow/safeguarding arrangement are recorded.
- Do not activate live checkout or seller payouts until the checklist above is signed off.

## Primary references

- [CBK December 2026 authorized PSP directory](https://centralbank.go.ke/licensed_institution/authorized-payment-service-providers/)
- [Paystack Kenya M-Pesa](https://paystack.com/docs/v2/ke/payments/channels/mpesa)
- [Paystack Kenya split payments](https://paystack.com/docs/v2/ke/payments/split-payments)
- [Flutterwave Kenya pricing](https://flutterwave.com/ke/pricing)
- [Flutterwave Kenya onboarding requirements](https://www.flutterwave.com/ke/support/onboarding/onboarding-requirements-for-using-flutterwave-in-kenya)
- [Flutterwave split payments](https://developer.flutterwave.com/docs/split-payments)
- [Flutterwave refunds](https://developer.flutterwave.com/docs/payment-operations/refunds)
- [Flutterwave merchant service agreement](https://flutterwave.com/ke/merchant-service-agreement)
- [Safaricom Daraja developer portal](https://developer.safaricom.co.ke/)
- [Safaricom Daraja B2C API](https://developer.safaricom.co.ke/apis/BusinessToCustomer)
- [Safaricom Daraja transaction status API](https://developer.safaricom.co.ke/apis/TransactionStatus)
- [Safaricom Daraja FAQs](https://developer.safaricom.co.ke/faqs)
- [Central Bank of Kenya — National Payments System](https://www.centralbank.go.ke/national-payments-system/)
- [Kenya National Payment System Act 2011](https://centralbank.go.ke/wp-content/uploads/media/NATIONAL-PAYMENT-SYSTEM-ACT-No-39-of-2011-21.pdf)


## Regulatory directory update

The CBK 17 December 2026 directory lists Paystack Payments Kenya Limited as a payment gateway provider for processing payments on behalf of merchants. Flutterwave was not found by name in the same directory search. This is a screening observation, not a conclusion that Flutterwave cannot lawfully serve Kenyan merchants: request the exact Kenyan contracting entity and any local PSP partner and verify the approved scope directly with CBK before contracting. See [Kenya provider and legal approval pack](./KENYA-PROVIDER-LEGAL-APPROVAL-PACK.md).

### ODPC registration — determine the exemption rather than assume it

The ODPC's published FAQ says controllers/processors are generally required to register, but an exemption may apply where **both** annual turnover/revenue is below KES 5 million **and** headcount is fewer than 10. The FAQ also lists categories that are not exempt regardless of size, including financial services and transport services. It further states that an organisation acting as both controller and processor must submit two separate applications and pay two fees. ONE MARKET must obtain Kenyan privacy counsel's classification of its marketplace, payment, freight and inspection activities and confirm the current ODPC position before relying on the small-entity exemption. The ODPC FAQ lists KES 4,000 for the micro/small category and a KES 50 convenience fee for M-Pesa/card payment; do not assume the fee tier until eligibility is confirmed.

ODPC source: https://odpc.go.ke/faqs/

