# ONE MARKET — launch acceptance test matrix

**Purpose:** A release gate for customer, seller, administrator and external-provider workflows. A checked item must have a dated test result/evidence reference; source-code presence alone is not a pass.

Status key:
- **Implemented / automated check** — code and a static/automated guard exist; still needs the listed staging or live integration test where applicable.
- **Pending staging** — requires the isolated buyer/seller staging service.
- **External dependency** — requires a provider, partner, regulator, lawyer, KRA or owner action.
- **Not implemented** — feature is not available yet.

## A. Account and identity

| ID | Test | Expected result | Current status |
|---|---|---|---|
| A01 | Register with valid email/password | Account created with safe default role | Pending staging |
| A02 | Register duplicate email | Conflict; no duplicate account | Pending staging |
| A03 | Login with wrong password | Generic failure; no account enumeration | Pending staging |
| A04 | Rate-limit repeated login/recovery attempts | Requests throttled; no credential leakage | Implemented / automated check |
| A05 | Request email verification | Single-use hashed token created; email sent only when provider configured | External dependency (Resend) |
| A06 | Verify expired/reused token | Rejected | Implemented / automated check |
| A07 | Reset password | Password changes; prior sessions invalidated | Implemented / automated check |
| A08 | Verify seller/admin role boundaries | Non-admin cannot access admin endpoints; role is checked against DB | Implemented / automated check |
| A09 | Disable account and revoke access | Disabled account cannot continue authenticated actions | Pending staging |
| A10 | Admin MFA/passkey | Privileged account protected by MFA/passkey | Not implemented |

## B. Seller onboarding and listings

| ID | Test | Expected result | Current status |
|---|---|---|---|
| B01 | Seller profile creation | Seller profile has correct owner and country | Pending staging |
| B02 | Seller KYC incomplete | Seller cannot list/receive restricted capabilities | Implemented / automated check |
| B03 | Product listing creation | Product has physical/digital product classification | Pending staging |
| B04 | Service listing creation | Service is a service, not shown as a physical product | Pending staging |
| B05 | Invalid/unsafe listing | Rejected or held for moderation | Pending staging |
| B06 | Listing image/name consistency | Uploaded image matches the actual listing; no unrelated stock image | Manual QA pending |
| B07 | MOQ and order multiple | Buyer cannot order below MOQ or invalid multiples | Pending staging |
| B08 | Concurrent purchase / stock exhaustion | Stock cannot go negative or oversell | Pending staging |
| B09 | Search products, companies and brands | Results are relevant and correctly typed | Manual QA pending |
| B10 | Seller suspends listing | Listing is not purchasable | Pending staging |

## C. Orders, delivery and disputes

| ID | Test | Expected result | Current status |
|---|---|---|---|
| C01 | Create order with payment disabled | No false paid status; no money claim | Implemented / automated check |
| C02 | Seller-only action by buyer | Denied | Pending staging |
| C03 | Buyer reads another buyer's order | Not found/denied | Pending staging |
| C04 | Seller accepts and dispatches | Only valid forward transitions allowed | Pending staging |
| C05 | Delivery code retrieval | Buyer can retrieve code only after seller marks delivered | Implemented / automated check |
| C06 | Wrong delivery code | Rejected; order remains delivered/uncompleted | Pending staging |
| C07 | Correct delivery code | Order completion recorded | Pending staging |
| C08 | 72-hour no-dispute sweep | Order workflow completes only; no payment release is implied | Implemented / automated check |
| C09 | Dispute before completion | Auto-completion blocked | Implemented / automated check |
| C10 | Buyer cancellation before dispatch | Stock restored; refund request created; no false refund success | Pending staging |
| C11 | Contact details before order | Hidden to reduce fee bypass | Manual QA pending |
| C12 | Refund partial/full/provider failure | Correct states, audit and reconciliation | Pending staging + PSP sandbox |

## D. Messaging and communication

| ID | Test | Expected result | Current status |
|---|---|---|---|
| D01 | Buyer/seller opens order conversation | Only order participants can access | Implemented / automated check |
| D02 | Non-participant opens conversation or SSE | 404/denied | Implemented / automated check |
| D03 | Message size over limit | Rejected | Implemented / automated check |
| D04 | Real-time message event | Other participant receives event; reconnect and polling fallback work | Pending staging |
| D05 | More than three streams per user | Additional stream rejected and cleanup frees slot | Implemented / automated check |
| D06 | Cancelled/refunded order messaging | New messages blocked | Implemented / automated check |
| D07 | SMS delivery | Only opted-in seller receives transactional SMS; provider ID recorded | External dependency (Africa's Talking credentials/sender approval) |
| D08 | WhatsApp delivery | Approved Meta template sent only to opted-in recipient; webhook status reconciled | External dependency (Meta business/number/templates and secrets) |
| D09 | Voice/video call | Secure WebRTC signaling, reliable TURN, permissions and cross-network tests | Not implemented |

## E. Procurement and supply

| ID | Test | Expected result | Current status |
|---|---|---|---|
| E01 | Buyer creates RFQ | RFQ visible only to eligible suppliers | Pending staging |
| E02 | Multiple supplier quotes | Buyer can compare price, grade, transport and delivery | Pending staging |
| E03 | Supplier quote edits/expiry | Version and validity handled safely | Pending staging |
| E04 | Stock reservation expiry | Expired reservation restores stock once | Implemented / automated check |
| E05 | Supply confirmation | Clearly labelled seller-reported availability, not guaranteed supply | Implemented / automated check |
| E06 | USSD callback validation | Session, signature, expiry and menu transitions verified | External aggregator/shortcode test |

## F. Logistics and inspection

| ID | Test | Expected result | Current status |
|---|---|---|---|
| F01 | Assign carrier | Only ACTIVE CARRIER can be assigned | Implemented / automated check |
| F02 | Cold-chain request | Carrier must have verified cold-chain capability | Implemented / automated check |
| F03 | Carrier callback | Authenticated callback and valid forward-only status transition | Implemented / automated check |
| F04 | Assign inspector | Only ACTIVE INSPECTOR can be assigned | Implemented / automated check |
| F05 | Independent inspection | Seller/carrier cannot self-approve the inspection | Pending staging |
| F06 | Inspection report | Report reference, scope, findings and evidence are recorded | Pending staging |
| F07 | Partner activation | Six due-diligence evidence checks required before ACTIVE | Implemented / automated check |
| F08 | Real carrier booking | Partner accepts booking and returns verified reference | External partner pilot |
| F09 | Real inspection | Partner conducts and returns verifiable report | External partner pilot |

## G. Payments and financial controls

| ID | Test | Expected result | Current status |
|---|---|---|---|
| G01 | Payment provider disabled | Checkout cannot claim real payment accepted | Implemented / automated check |
| G02 | Sandbox M-Pesa success/failure/pending | Correct state transitions and reconciliation | Pending PSP sandbox |
| G03 | Webhook signature invalid | Rejected and audited | Implemented / automated check |
| G04 | Duplicate webhook | Idempotent; no double credit/order | Pending PSP sandbox |
| G05 | Amount/currency mismatch | Quarantined; never marks paid | Implemented / automated check |
| G06 | Provider refund submission | Duplicate/uncertain request guarded and audited | Implemented / automated check |
| G07 | Provider refund final status | Only final provider-paid status marks refund successful | Implemented / automated check |
| G08 | Seller payout | Only provider-supported, contract-approved payout; reconcile ledger | Not implemented |
| G09 | 72-hour protected funds hold | Requires provider-controlled compliant hold and written contract | External PSP/legal approval |
| G10 | Daily ledger/settlement reconciliation | Gross, fees, refunds, disputes and seller liabilities balance | Pending PSP integration |

## H. Admin, trust and operations

| ID | Test | Expected result | Current status |
|---|---|---|---|
| H01 | Admin removes listing | Action reason and actor audited | Pending staging |
| H02 | Admin complaint inbox | Complaint is assigned, tracked and resolved with audit | Pending staging |
| H03 | Weekly review report | Counts, trends and moderation actions reconcile | Pending staging |
| H04 | Fraud/bot risk alert | Risk signals are explainable and human-reviewable | Pending staging |
| H05 | Partner due-diligence checklist | Cannot activate without all required attestations | Implemented / automated check |
| H06 | Admin refund controls | Owner/admin permissions enforced and actions audited | Implemented / automated check |
| H07 | Admin MFA | Required before production privileged actions | Not implemented |

## I. Privacy, legal, tax and compliance

| ID | Test | Expected result | Current status |
|---|---|---|---|
| I01 | Privacy notice and terms | Accurate controller identity, purposes, retention, sharing and rights | External legal review |
| I02 | ODPC registration assessment | Determine exemption/registration duties for controller and processor roles | External legal/ODPC |
| I03 | Data subject access/correction/deletion | Requests handled within statutory timelines and lawful retention | Pending implementation/legal review |
| I04 | DPIA | Complete if processing is likely to result in high risk | External privacy counsel |
| I05 | Processor agreements | Signed DPAs with hosting, messaging, payments, logistics and inspection vendors | External contracts |
| I06 | Cross-border data transfer | Document safeguards and recipient locations | External privacy counsel |
| I07 | KRA tax treatment | Confirm marketplace classification, tax base, withholding, VAT and invoicing | External tax adviser/KRA |
| I08 | Consumer rules | Internet-agreement disclosures, cancellation, refund and complaint rules approved | External counsel |
| I09 | Product-specific permits | Restricted goods/categories gated by applicable licences | External legal review |

## J. Performance, accessibility and recovery

| ID | Test | Expected result | Current status |
|---|---|---|---|
| J01 | Keyboard-only navigation | All essential flows usable without mouse | Manual QA pending |
| J02 | Mobile viewport / slow network | Layout and checkout remain usable | Manual QA pending |
| J03 | Accessibility contrast and labels | WCAG-oriented checks pass | Manual QA pending |
| J04 | Load/concurrency test | No database pool exhaustion or unbounded SSE load | Pending staging |
| J05 | Backup restore drill | Restore verified to a clean environment | Pending operations |
| J06 | Error monitoring and alerting | Failures are visible without leaking secrets/PII | Pending operations |
| J07 | Incident response | Payment, privacy, fraud and partner incidents have named owners and runbooks | Pending operations |

## Release decision

ONE MARKET is **not approved for unrestricted public launch** until:
1. The staging service is configured and all applicable staging tests pass.
2. PSP/legal approval is in writing and the complete payment lifecycle is certified.
3. Required partners are contracted and pass pilot tests.
4. Privacy, tax, consumer and sector-specific compliance are signed off.
5. Critical security, recovery, accessibility and performance checks pass.

A simulation, automated source assertion, provider API adapter, or candidate company is not evidence of a live transaction, a completed inspection, a signed contract or regulatory approval.
