# ONE MARKET — Kenya tax-compliance framework

**Status: design safeguards and release gates only. Tax collection, withholding and eTIMS submission are NOT live.**

This framework is deliberately fail-closed. It prevents the marketplace from inventing a tax rate or silently treating the platform commission as a tax. A Kenyan tax adviser must map the actual legal seller, platform operator, payment flow, contracts and tax base before any tax deduction or remittance is enabled.

## 1. Seller onboarding and tax profile

Collect only what is necessary, protect it as confidential financial/personal data, and restrict access by role:

- Seller type: individual / sole proprietor / partnership / company / other legal entity.
- Country of tax residence and country of establishment.
- Legal name matching the tax registration, KRA PIN (where legally required), and business registration details where applicable.
- VAT registration status, VAT PIN/obligation status, effective dates and evidence/reference where applicable.
- eTIMS readiness / invoicing method, recorded as a capability/status—not as a claim that ONE MARKET is connected to KRA.
- Tax profile review status, reviewer, timestamp, evidence reference and reason for any exception.

Do not collect passwords, iTax credentials, OTPs or full identity documents in ordinary profile fields. Use a vetted identity/tax verification provider and secure document storage if evidence collection is legally necessary.

## 2. Transaction-level tax classification

Before checkout or payout, classify each transaction using a versioned rule approved by the tax owner:

- Physical goods, marketplace services, platform fees, delivery/logistics, insurance and cross-border supplies must remain distinct line items.
- Determine supplier, customer type, place of supply, tax residence, VAT status, exempt/zero-rated/standard-rated status and whether the platform is principal, agent, marketplace operator or payment facilitator under the signed contracts.
- Store the rule ID/version, legal basis, tax base, rate, amount, currency, rounding method and effective dates with the transaction.
- Never infer a seller's tax status solely from a seller-entered free-text claim.
- Do not apply a generic VAT rate to all goods/services. Product and service tax treatment can differ.

## 3. Withholding and platform commission

- Keep the 5% ONE MARKET commission as a separate commercial charge.
- Do not deduct a flat 5% from seller proceeds unless written Kenyan tax advice and KRA confirmation establish the applicable taxpayer, withholding agent, tax base, rate, timing and transaction scope for the platform's exact model.
- The Income Tax Act, Cap. 470, section 10(4) and Third Schedule require specific analysis for digital marketplace/platform payments. Resident and non-resident treatment must not be collapsed into one rule.
- Withholding VAT is a separate regime and applies to appointed withholding VAT agents and qualifying taxable supplies; do not treat every buyer as an agent.
- Any withholding must create a traceable liability, remittance status, KRA payment reference and certificate reference. Reconcile deductions to provider settlement and KRA remittances.

## 4. VAT and eTIMS readiness

- Track whether each seller/platform entity is VAT-registered and which entity is legally responsible for issuing the tax invoice.
- Support invoice/receipt records for the seller's sale and a separate invoice for ONE MARKET's commission/fees where applicable.
- Design an integration boundary for an approved eTIMS solution (including applicable OSCU/VSCU route) but do not claim compliance or transmit invoices until KRA/provider integration is approved and tested.
- Preserve invoice number, issue time, buyer PIN where required, taxable value, tax breakdown, credit-note reference and transmission/acknowledgement status.
- Support credit notes and tax adjustments for cancellations, refunds, partial refunds, returns and chargebacks; never erase the original invoice/ledger event.
- KRA's published guidance states VAT registration is generally required at KES 5 million annual taxable supplies, with special rules for non-resident digital-service suppliers. Verify the current law and exemptions for the particular supplier and supply.

## 5. Payout, refunds and reconciliation

- Seller payout statement must separate gross sale, platform commission, delivery/inspection/insurance charges, VAT (if applicable), withholding (only if approved), refunds/chargebacks and net payout.
- Never label a tax estimate as tax withheld or tax paid.
- On refund, reverse or adjust the related tax liability using a linked credit-note/adjustment entry, subject to the approved tax rules.
- Reconcile order ledger, payment provider settlement, seller payout, invoice records and tax remittance on a scheduled basis; flag differences for finance review.
- Keep immutable, append-only financial/tax audit events; corrections are compensating entries, not destructive edits.

## 6. Records, privacy and access

- Retain transaction, invoice, tax calculation, payout and supporting records for the legally required period, confirmed by Kenyan counsel; apply legal holds where required.
- Encrypt sensitive tax identifiers at rest and in transit, mask them in ordinary UI, and log every privileged view/export/change.
- Enforce least-privilege access; seller sees only their own profile, invoices, payout and tax statements. Admin exports require authorization and audit logging.
- Do not expose tax identifiers in public seller profiles, URLs, logs, analytics or customer-facing receipts unless legally required.

## 7. Admin controls and reporting

Provide a finance/tax control panel for:

- Tax rule versions, effective dates, approval evidence and who enabled them.
- Seller tax-profile review queue and missing/expired evidence.
- Invoice/eTIMS transmission failures and credit-note queue.
- Withholding liabilities, remittance due dates, certificates and reconciliation exceptions.
- Monthly transaction summaries split by goods/services, country, seller residence, VAT status and tax treatment.
- Exportable audit reports with access logs.

No administrator should be able to activate a tax rate by editing a seller profile or a listing. Enabling a rule requires documented legal approval, maker-checker approval and an audit event.

## 8. Launch gates

Kenya must remain disabled until the existing `CountryGate.taxReviewed` approval is set after documented review. Before that approval:

- No automated tax deductions or remittances.
- No claim that ONE MARKET issues KRA-compliant eTIMS invoices.
- No checkout/payout launch in Kenya while any country gate remains incomplete.

Required sign-off: Kenyan tax adviser and, where necessary, written KRA clarification on section 10(4), withholding tax, VAT/eTIMS, the tax base, the person liable, refunds/chargebacks and cross-border sellers. Recheck current Finance Act amendments and commencement dates immediately before launch.

## Official KRA references

- Income Tax Act (Cap. 470), legislation as at 1 July 2026: https://www.zd.kra.go.ke/images/publications/Income-Tax-Act-2026.pdf
- VAT on Digital Marketplace Supply FAQs: https://www.kra.go.ke/helping-tax-payers/faqs/vat-on-digital-marketplace-supply
- KRA VAT guidance: https://www.kra.go.ke/individual/filing-paying/types-of-taxes/value-added-tax
- KRA eTIMS overview: https://www.kra.go.ke/services/service/16
- KRA eTIMS and invoice validation notice: https://www.kra.go.ke/news-center/public-notices/2323-validation-of-income-and-expenses-in-the-income

This document is an engineering control specification, not tax or legal advice. KRA publications and legislation can change; verify the current consolidated law and commencement dates before launch.
