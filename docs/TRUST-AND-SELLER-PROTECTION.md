# ONE MARKET trust and seller-protection controls

## Implemented in source

### Seller identity
- Existing seller onboarding records the verification provider and reference.
- A seller-entered provider/reference remains a claim only.
- Admin approval is blocked unless trusted provider verification evidence has been recorded (`PROVIDER_VERIFIED`).
- Never upload raw ID documents into general support messages; use a contracted KYC/KYB provider's secure hosted flow.

### High-value product inspection
- Checkout checks a configurable threshold (`HIGH_VALUE_INSPECTION_THRESHOLD_KES`, default KES 50,000 per listing unit).
- Above the threshold, the buyer must have a `PASSED` inspection for that listing, completed within the prior 30 days, before checkout.
- A requested inspection is not a confirmed booking; the inspector must accept, perform and report it.
- This gate currently applies to product checkout. Service engagements need their own milestone/acceptance workflow.

### Payout transparency
- Payout request creation stores an estimated payout date based on `PAYOUT_ESTIMATE_BUSINESS_DAYS` (default 3 business days, weekends excluded).
- `GET /api/workflows/seller/payouts` returns payout status and estimated date.
- Estimate is not a guarantee; public holidays, provider review, compliance checks and bank processing are not modelled.
- Payout remains a staff/provider-controlled process; recording an approval does not itself transfer funds.

### Complaint response standards
- New complaints receive a 24-hour first-response target and 72-hour resolution target (elapsed hours, not business hours).
- Customers can read their own complaint thread and add messages.
- Staff can reply; first staff reply is timestamped, and the admin queue flags missed response/resolution targets.
- Endpoints: `POST /api/workflows/complaints`, `GET /api/workflows/complaints/:id`, `POST /api/workflows/complaints/:id/messages`, `GET /api/assurance/admin/complaints`, `POST /api/assurance/admin/complaints/:id/reply`.
- Automatic SMS/email alerts and escalation jobs are not connected; staff must monitor the queue until a notification provider and worker are deployed.

## Still requiring external approval or integration

- Actual identity/KYB verification requires a contracted provider and credentials.
- Independent inspection requires a real inspection network, booking acceptance, evidence authenticity and dispute rules.
- Payout dates need provider SLAs and a deployed settlement integration.
- Complaint targets need staffed coverage, notifications and escalation operations.
- Tax treatment must be signed off by a Kenyan tax adviser/KRA before any automated withholding is enabled.

## Tax implementation safety

ONE MARKET's proposed 5% commission is a commercial fee and must be separately itemised. The Income Tax Act has a 5% resident withholding rate on income deemed to have accrued from a digital marketplace, but the statutory provisions must be applied to the platform's real legal and payment structure. This source package deliberately does not deduct 5% from sellers or claim that the rate applies to every seller's gross sales. See `KENYA-TAX-IMPLEMENTATION-NOTE.md`.
