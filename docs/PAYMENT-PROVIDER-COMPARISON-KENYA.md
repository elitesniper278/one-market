# ONE MARKET — Kenya payment-provider comparison

**Decision status: no provider selected.** `PAYMENT_PROVIDER=disabled` is the required default until commercial onboarding, regulatory review, written marketplace approval and sandbox acceptance are complete.

Research snapshot: 22 December 2026. Provider features, fees and regulatory status can change; obtain current written quotations and contract terms before selecting.

## Requirements for ONE MARKET

1. Collect KES from Kenyan buyers, preferably M-Pesa and cards.
2. Support one buyer order with one seller initially; multi-seller carts can follow later.
3. Support the platform's 5% commission without misrepresenting it as a separate buyer fee.
4. Hold/restrict seller funds until delivery or service milestones are accepted, where legally permitted.
5. Support partial/full refunds, reversals, disputes, chargebacks, failed payouts and reconciliation.
6. Provide seller onboarding/KYC/KYB, seller subaccounts or linked merchants, auditable payout references and webhooks.
7. Confirm the exact ONE MARKET marketplace business model in writing, not merely standard online checkout.

## Shortlist

| Provider | What public documentation supports | Main gap for ONE MARKET | Current view |
|---|---|---|---|
| **eConfirm** | Its API documentation describes marketplace escrow, linked merchant businesses, platform commission, hosted checkout, signed webhooks, release and reversal flows. API v2 currently documents KES and Safaricom M-Pesa only, KES 100 minimum, and a KES 500,000 principal cap after account verification. | No card rail in the described v2 flow. Must independently verify the contracting legal entity, CBK authorization/regulated partner structure, safeguarding arrangements, custody of funds, dispute process, insurance/segregation, fees, SLA and actual marketplace onboarding eligibility. The CBK directory evidence reviewed did not establish its authorization; this is an unresolved diligence item, not a finding that it is unauthorized. | **Best functional fit to investigate first**, not approved or selected. |
| **Paystack Kenya** | CBK's 10 August 2026 directory lists Paystack Payments Kenya Limited. Kenya developer docs describe subaccount, saved and dynamic split payments for marketplace vendors; when funds settle, each party's share goes to its bank account. | Split settlement is not the same as delivery-triggered escrow. Public docs reviewed do not establish a delivery hold/release control. Confirm M-Pesa/card method availability on the actual Kenyan merchant account, payout timing, refund and chargeback handling, seller KYC and marketplace approval. | Strong conventional marketplace-split candidate; not sufficient alone for buyer-protection hold. |
| **Flutterwave** | Public docs describe marketplace split payments through subaccounts and a commission split; vendor amounts settle according to the applicable settlement cycle. Kenya merchant materials describe online collections and transfers. | A split is not an escrow hold until delivery. Obtain written confirmation that ONE MARKET may onboard and pay out third-party sellers, and confirm the Kenya-specific payment rails, seller onboarding, delayed settlement options, refunds, disputes and fees. | Good collection/split alternative; not sufficient alone for delivery-triggered escrow. |
| **Pesapal** | CBK's 10 August 2026 directory lists Pesapal Limited. Its public materials describe an API for M-Pesa, Airtel Money and cards, an e-commerce/marketplace offering, and a merchant trust-account settlement model. | Public documentation reviewed does not clearly establish marketplace subaccounts or buyer-acceptance-controlled seller release. Clarify who legally holds funds, how seller payouts work, whether delayed release is contractually supported, and whether the trust account structure applies to ONE MARKET's model. | Strong Kenya collection candidate; escrow/split capability needs written confirmation. |

## Regulatory and commercial checks

- The CBK directory dated 10 August 2026 lists Paystack Payments Kenya Limited and Pesapal Limited and describes their approved payment-services scope. Confirm the current live directory and the exact contracting entity before signing.
- Do not assume a provider's global brand or foreign licence automatically authorizes a Kenyan marketplace flow. Verify the Kenya contracting entity, CBK authorization or regulated-partner arrangement, and whether ONE MARKET itself needs any authorization or other approvals.
- Obtain written answers on whether provider funds are safeguarded/segregated, who is the legal merchant of record, who bears chargebacks, whether seller funds can be held until delivery, what happens during disputes, and whether split payouts can be delayed or reversed.
- Get a fee schedule including collection, M-Pesa, card, payout, refund, chargeback, FX, reserve and minimum-volume fees. Compare the effective cost against the 5% gross commission.
- Require a sandbox demonstration for buyer payment, seller onboarding, delayed release, buyer dispute, partial refund, full reversal, seller payout, webhook retries and reconciliation.

## Recommended procurement sequence

1. Ask eConfirm for its Kenyan contracting entity, current CBK authorization/regulated-partner evidence, safeguarding terms, full fees, seller onboarding requirements, limits and SLA. Its documented API appears closest to the desired M-Pesa escrow workflow.
2. In parallel, request marketplace-specific proposals from Paystack and Pesapal, asking whether they can add a delivery-triggered hold/release arrangement rather than only ordinary split settlement.
3. Keep Flutterwave as an alternative if it provides written Kenya marketplace approval and a suitable delayed-settlement arrangement.
4. Select only after Kenyan legal/payment counsel reviews the contracts and the chosen provider passes end-to-end sandbox tests.

## Current implementation consequence

- No provider is selected.
- `.env.example` keeps `PAYMENT_PROVIDER=disabled`.
- The existing Flutterwave checkout adapter remains inactive and is not presented as the chosen provider.
- Do not accept live funds or claim escrow/buyer-protected settlement until the selected provider integration is implemented and approved.
- The 5% commission remains a recorded business rule; it is not currently collected automatically by the payment adapter.

## Primary sources

- Central Bank of Kenya, [Authorized Payment Service Providers directory](https://centralbank.go.ke/licensed_institution/authorized-payment-service-providers/) and [10 August 2026 directory PDF](https://www.centralbank.go.ke/wp-content/uploads/2026/09/Directory-of-Authorized-Payment-Service-Providers-August-10-2026.pdf).
- Paystack, [Kenya split-payments documentation](https://paystack.com/docs/v2/ke/payments/split-payments).
- Flutterwave, [Split Payments documentation](https://developer.flutterwave.com/docs/split-payments).
- Pesapal, [Developer documentation](https://developer.pesapal.com/) and [business FAQs](https://www.pesapal.com/business/faqs).
- eConfirm, [Marketplace escrow API v2 documentation](https://econfirm.co.ke/api/documentation).


Regulatory note: the current CBK directory (17 December 2026) lists Paystack Payments Kenya Limited for merchant payment processing. A search of that directory did not find Flutterwave by name. Obtain written proof of Flutterwave's Kenyan contracting entity/partner and approved scope before using it.
