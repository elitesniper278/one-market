# Kenya marketplace tax implementation note — 28 December 2026

## Important correction before enabling deductions

Do **not** deduct 5% from every resident seller's gross order proceeds based only on the short summary that accompanied the product request. The current consolidated Income Tax Act (Cap. 470), legislation as at 1 July 2026, contains a specific provision at section 10(4) for a resident or non-resident owner/operator of a digital marketplace or platform that makes or facilitates payments in respect of digital content monetisation, property or services. Section 10(4) deems the relevant amount to be income accrued in or derived from Kenya. The Third Schedule includes a withholding rate of 5% for resident income deemed to have accrued from a digital marketplace and 20% for non-resident income.

The statutory wording, including the interaction between the platform operator, seller, payment facilitator, the amount being deemed income, and the withholding mechanism, must be mapped to ONE MARKET's actual contracts and flow by a Kenyan tax adviser and confirmed with KRA. It is not safe to assume this is a universal 5% deduction from the seller's sale proceeds.

Official reference: KRA-hosted Income Tax Act (Cap. 470), legislation as at 1 July 2026, section 10(4) and Third Schedule, resident/non-resident rates. The published copy itself notes outstanding amendments under Act No. 19 of 2026; the current amended law and commencement provisions must be checked before launch.

## Implementation decision

- ONE MARKET's proposed 5% marketplace commission remains a separate commercial fee.
- No automatic 5% seller deduction or tax remittance has been activated in code.
- Keep tax treatment as a launch gate until written advice confirms the taxpayer, tax base, rate, residency rules, timing, collection agent, filing/remittance deadline, certificates and treatment of refunds/chargebacks.
- After sign-off, implement a versioned tax configuration and immutable tax ledger entries with the legal basis, tax base, rate, currency, seller/platform beneficiary, withholding certificate reference, remittance status and audit trail.
- Do not use a mutable environment variable as the sole record of tax liabilities.

This is an engineering implementation note, not tax or legal advice.
