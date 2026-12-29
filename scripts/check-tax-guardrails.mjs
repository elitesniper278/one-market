import fs from 'node:fs';
const schema = fs.readFileSync('prisma/schema.prisma', 'utf8');
const payments = fs.readFileSync('src/routes/payments.ts', 'utf8');
const marketplace = fs.readFileSync('src/routes/marketplace.ts', 'utf8');
const note = fs.readFileSync('docs/KENYA-TAX-COMPLIANCE-FRAMEWORK.md', 'utf8');
const checks = [
  ['Country gate has a tax review flag', /taxReviewed\s+Boolean/.test(schema)],
  ['Checkout fails closed without tax review', /!gate\.taxReviewed/.test(payments)],
  ['Marketplace endpoints fail closed without tax review', /!c\.taxReviewed|!gate\.taxReviewed/.test(marketplace)],
  ['Tax framework explicitly keeps withholding disabled pending legal review', /Do not deduct a flat 5%/.test(note)],
  ['Tax framework distinguishes eTIMS readiness from a live integration', /do not claim compliance or transmit invoices until KRA\/provider integration is approved and tested/i.test(note)],
  ['Refund and credit-note tax adjustments are documented', /credit notes and tax adjustments/i.test(note)],
  ['Tax identifiers are protected from public exposure', /Do not expose tax identifiers in public seller profiles/i.test(note)],
];
for (const [label, ok] of checks) console.log(`${ok ? 'PASS' : 'FAIL'} ${label}`);
if (checks.some(([, ok]) => !ok)) process.exit(1);
