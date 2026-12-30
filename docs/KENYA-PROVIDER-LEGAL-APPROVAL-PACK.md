# ONE MARKET — Kenya payment-provider and legal approval pack

**Research date:** 30 December 2026  
**Launch jurisdiction:** Kenya  
**Payment state:** Disabled. This document is a readiness review, not a legal opinion or evidence of regulatory approval.

## Executive decision

Do not enable live checkout, marketplace fund custody, delayed seller release, split settlement or automatic seller payouts yet.

For the first Kenyan provider-approval discussion, approach **Paystack Payments Kenya Limited** as the lead candidate and keep Flutterwave as a secondary technical candidate pending written confirmation of its Kenyan regulated contracting entity and local partner. The Central Bank of Kenya's 17 December 2026 authorized-PSP directory lists Paystack Payments Kenya Limited as a payment gateway provider permitted to facilitate payment processing on behalf of merchants. The same directory was searched for Flutterwave by name and no matching entity was found. This does not establish that Flutterwave cannot serve Kenya; it means ONE MARKET must obtain written confirmation of the exact Kenya contracting entity, licensed local PSP partner (if any), and permitted scope before contracting.

Paystack's Kenya developer documentation describes M-Pesa STK Push, bank and mobile-money transfer recipients, and vendor subaccount splits. Its documentation says split payments settle the partner shares when the transaction settles. That is not the same as a conditional three-day hold or escrow. Paystack's Kenya M-Pesa refund guidance directs merchants to contact support with transaction details for a refund; do not assume all M-Pesa refunds can be automated by API.

Flutterwave has an implemented technical adapter in this repository for V3 refund initiation and settlement listing, but it remains inactive until merchant approval and production credentials exist. Its API response is not treated as proof that the customer received the refund.

## 1. Provider shortlist and approval questions

### Lead candidate: Paystack Payments Kenya Limited

The CBK directory (17 December 2026) lists Paystack Payments Kenya Limited and approves it to provide a platform that facilitates processing payments on behalf of merchants.

Public Kenya documentation:
- M-Pesa STK Push: https://paystack.com/docs/v2/ke/payments/channels/mpesa
- Split payments: https://paystack.com/docs/v2/ke/payments/split-payments
- Subaccounts: https://paystack.com/docs/v2/ke/payments/split-payments/subaccounts
- Kenya transfers: https://paystack.com/docs/v2/ke/disbursements/get-started
- Transfer recipients: https://paystack.com/docs/v2/ke/disbursements/transfers/recipients
- M-Pesa refunds: https://support.paystack.com/en/articles/2128322

Written answers required before choosing:
1. Can Paystack onboard ONE MARKET as a multi-vendor marketplace, not just a single merchant?
2. Can each seller be onboarded/KYC-verified as a subaccount or beneficiary? What seller legal forms and IDs are accepted?
3. Does Paystack support cards and M-Pesa for this specific merchant account and business category?
4. Can funds be conditionally held until delivery confirmation and a 72-hour dispute window? If not, is there a licensed partner product that can lawfully provide it?
5. If a split is used, when exactly does each seller's money settle and can a dispute pause or reverse that settlement?
6. What are the refund flows and service-level targets for card, M-Pesa and bank transfers? Which refunds require manual support?
7. Who bears chargebacks, fraud losses, negative balances and failed vendor payouts?
8. Can ONE MARKET initiate seller transfers from its account? What authorisation, OTP, limits and reconciliation controls apply?
9. Who is merchant of record and who is responsible for customer receipts, tax invoices, refunds and consumer complaints?
10. What fees, minimums, settlement schedules, reserves, rolling holds, chargeback fees and termination rights apply?

### Secondary candidate: Flutterwave

The current code includes a server-side V3 refund endpoint and read-only settlement lookup. Before activating it, obtain:
- the exact Kenyan legal entity contracting with ONE MARKET;
- the Kenyan CBK-authorised PSP partner (if the contracting entity itself is not listed);
- the CBK licence/approved service scope that covers the actual collection and payout flow;
- written marketplace and seller-subaccount approval;
- written confirmation of settlement timing, reserve/hold mechanics, refunds, chargebacks and seller payouts;
- confirmation that webhook events and refund final-status semantics match the V3 integration implemented here.

Do not treat a global provider's presence in Kenya, a website, or an API key as proof of local regulatory approval for the proposed funds flow.

### Additional Paystack contract gate

Paystack's current Kenya Merchant Services Agreement states in its card-payments section that card-scheme rules restrict Paystack from onboarding another payment service provider as a merchant and require the merchant not to act as a payment service provider or provide payment aggregation services. Because ONE MARKET is a multi-seller marketplace, obtain written clarification from Paystack on whether the proposed seller onboarding, checkout, platform commission and split-settlement design falls within that restriction for card transactions, and whether Paystack has an approved marketplace/subaccount arrangement. This clause should not be overstated as a blanket ban on every possible marketplace use or every payment rail. Obtain written confirmation that the proposed seller onboarding, checkout, split settlement and platform fee model is permitted under the exact merchant agreement. Do not infer marketplace approval from the fact that M-Pesa and cards are technically available.

Official terms: https://paystack.com/ke/terms

## 2. Kenya payments law — counsel sign-off required

The National Payment System Act, 2011 and National Payment System Regulations, 2014 regulate payment systems and payment service providers. CBK describes PSPs broadly to include persons that send, receive, store or process payments through electronic systems. The Regulations require authorisation before a person conducts PSP business.

The CBK December 2026 Customer and Merchant Onboarding Directive is mandatory for licensed PSPs and, where applicable, their agents and merchants. It sets minimum customer/merchant identification, verification, due diligence, ongoing monitoring and risk controls.

Counsel must answer in writing:
- Is ONE MARKET only a marketplace/technical agent of the selected PSP, or would its collection, custody, pooling, delayed release or payout activity constitute regulated payment services?
- Can the marketplace receive the buyer's funds into its own account before paying sellers?
- Is a trust, escrow, safeguarding or other licensed arrangement required?
- Who is legally responsible for the funds at every stage, including during disputes and provider outages?
- Can the proposed 3-day hold be provided by the PSP under its existing licence and contract?
- What AML/CFT, sanctions screening, record-keeping, suspicious transaction escalation and merchant-monitoring duties apply to ONE MARKET and its sellers?

Until answered, ONE MARKET must not call its flow "escrow", promise funds are held, or receive/pool customer funds outside the provider's approved model.

## 3. Tax review — high-priority issue

The Income Tax Act (Cap. 470), consolidated as at 1 July 2026, defines a digital marketplace as a platform enabling users to sell or provide services, goods or other property to other users. Section 10(4) addresses income deemed to accrue to an owner/operator of a digital marketplace or platform that makes or facilitates payment in respect of digital content monetisation, property or services.

The 2026 Act's Fourth Schedule shows different withholding rates for income deemed to accrue from a digital marketplace: 20% for non-resident withholding and 5% for resident withholding. The consolidated PDF itself notes outstanding amendments (Act No. 19 of 2026). This is not a basis to automatically deduct 5% from each sale. Kenyan tax counsel and KRA must confirm the current enacted text, the relevant taxpayer, the withholding agent, the taxable base, and whether the amount is gross transaction value, platform income/commission, or another amount for ONE MARKET's exact structure.

Other tax questions:
- Is ONE MARKET a resident Kenyan company, non-resident operator, agent, or another structure?
- Does the 5% platform fee attract VAT, and when does ONE MARKET have VAT registration obligations?
- How should seller gross sales, platform commission, payment fees, refunds, chargebacks and seller payouts be recorded?
- Which party issues eTIMS-compliant invoices/receipts and maintains seller tax information?
- Does the platform have any withholding or reporting duties for seller payments, professional services, transport or other service categories?
- What is the current treatment of digital marketplace income after the 2026 amendments and any implementing regulations?

Do not treat the 5% platform commission as a tax rate. Do not hard-code tax withholding into payouts until counsel and KRA confirm the correct treatment.

## 4. Data protection and account recovery

ONE MARKET will process names, phone numbers, email addresses, seller/business details, order histories, payment references, complaints, messages and potentially identity/KYC documents.

Before launch:
- determine whether ONE MARKET is a data controller and/or processor for each processing purpose;
- determine whether ODPC registration is required or whether a statutory exemption applies;
- publish a clear privacy notice and lawful-purpose/retention schedule;
- document processor agreements with hosting, email, payment, messaging and logistics vendors;
- complete a data-protection impact assessment where the processing is likely to create high risk;
- document data-subject access, correction, objection and deletion request handling;
- review international transfers and safeguards for data stored or accessed outside Kenya;
- establish incident detection, response and ODPC/data-subject notification procedures;
- restrict access to KYC documents, financial records, support messages and audit logs.

ODPC states that registration requirements under section 18 and the 2021 registration regulations apply to controllers and processors unless an exemption applies. Do not assume ONE MARKET is exempt without checking the current thresholds and business category.

## 5. Consumer, marketplace and product compliance

Before any customer can place a live order, the marketplace should clearly disclose:
- legal identity and contact details of ONE MARKET and the seller;
- whether the seller is a trader or private individual where relevant;
- accurate product/service description, quantity, unit, grade, availability and total price;
- taxes, delivery charges, inspection costs and all other mandatory fees;
- delivery method, delivery estimate, cancellation rules and refund/dispute process;
- the role of the platform versus the seller, carrier and payment provider;
- how to accept/decline an internet agreement and correct errors before ordering;
- how the buyer receives and retains the agreement/receipt.

Consumer Protection Act, 2012 provisions on internet agreements and cancellation must be reviewed against the live checkout and terms. Category-specific approvals may also apply (for example food safety, standards, weights and measures, plant/animal health, medicines, cosmetics or other regulated goods). A generic marketplace seller declaration does not replace sector permits.

## 6. Business and provider application documents to assemble

The owner/company must supply these to the provider and Kenyan counsel:
- certificate of incorporation/business registration and current company search;
- KRA PIN and tax compliance status;
- directors, beneficial owners, ownership structure and authorised signatory;
- business address, contact details and bank settlement account;
- business plan and ONE MARKET product/service category list;
- seller onboarding, KYC and prohibited-products policies;
- customer journey, payment flow, refund/dispute flow and seller payout diagram;
- projected monthly transaction volume, average ticket, high-value transaction limits and chargeback assumptions;
- website, terms, privacy notice, refund policy and complaints process;
- information security and incident response summary;
- proof of domain ownership and provider webhook endpoint;
- requested countries, currencies, payment methods and settlement currencies.

No application should be signed or submitted with guessed company details or unverified representations.

## 7. Launch gates — all must be signed off

| Gate | Required evidence | Current state |
|---|---|---|
| PSP identity and local licence scope | Provider contract entity + CBK scope / partner evidence | Outstanding |
| Marketplace onboarding | Written approval for ONE MARKET and seller subaccounts | Outstanding |
| Funds custody / 72-hour hold | Contracted licensed hold/safeguarding model | Outstanding |
| Refunds | Sandbox and live tests for card + M-Pesa + final-status reconciliation | Code groundwork; provider test outstanding |
| Seller payouts | Verified seller beneficiaries, payout API and reconciliation | Not enabled |
| CBK / payments counsel | Written legal opinion on the complete funds flow | Outstanding |
| Tax | Written KRA/tax adviser position and accounting design | Outstanding |
| ODPC | Registration/exemption determination, privacy notice and processor contracts | Outstanding |
| Consumer protection | Terms, disclosures, cancellations and category permits review | Outstanding |
| Security | Independent penetration test and recovery/fraud test evidence | Outstanding |

**Payment launch remains blocked** until every relevant gate is completed and the owner authorises activation. Keep `PAYMENT_PROVIDER=disabled` and the Kenya CountryGate legal/payment approval flags false until then.

## Official and provider references

- CBK authorized PSP directory (17 December 2026): https://centralbank.go.ke/licensed_institution/authorized-payment-service-providers/
- CBK December 2026 PSP Customer and Merchant Onboarding Directive: https://www.centralbank.go.ke/wp-content/uploads/page/Regulatory-Directive-to-Payment-Service-Providers-on-Customer-and-Merchant-Onboarding.pdf
- National Payment System Act / Regulations: https://www.centralbank.go.ke/national-payments-system/
- Paystack Kenya documentation: https://paystack.com/docs/v2/ke
- Flutterwave Kenya pricing: https://flutterwave.com/ke/pricing
- Flutterwave refunds: https://developer.flutterwave.com/docs/payment-operations/refunds
- ODPC data protection laws: https://odpc.go.ke/data-protection-laws-kenya
- ODPC registration regulations: https://www.odpc.go.ke/wp-content/uploads/2024/03/THE-DATA-PROTECTION-REGISTRATION-OF-DATA-CONTROLLERS-AND-DATA-PROCESSORS-REGULATIONS-2021.pdf
- Income Tax Act, Cap. 470 (2026 consolidation): https://www.zd.kra.go.ke/images/publications/Income-Tax-Act-2026.pdf
- Consumer Protection Act, 2012: https://new.kenyalaw.org/akn/ke/act/2012/46/eng@2012-12-14

### ODPC registration — determine the exemption rather than assume it

The ODPC's published FAQ says controllers/processors are generally required to register, but an exemption may apply where **both** annual turnover/revenue is below KES 5 million **and** headcount is fewer than 10. The FAQ also lists categories that are not exempt regardless of size, including financial services and transport services. It further states that an organisation acting as both controller and processor must submit two separate applications and pay two fees. ONE MARKET must obtain Kenyan privacy counsel's classification of its marketplace, payment, freight and inspection activities and confirm the current ODPC position before relying on the small-entity exemption. The ODPC FAQ lists KES 4,000 for the micro/small category and a KES 50 convenience fee for M-Pesa/card payment; do not assume the fee tier until eligibility is confirmed.

ODPC source: https://odpc.go.ke/faqs/

