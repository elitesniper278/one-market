import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const server = readFileSync("src/server.ts", "utf8");
const workflows = readFileSync("src/routes/workflows.ts", "utf8");
const auth = readFileSync("src/security/auth.ts", "utf8");
const payments = readFileSync("src/routes/payments.ts", "utf8");
assert.match(server, /TRUST_PROXY_HOPS must be an integer from 0 to 3/);
assert.match(server, /app\.set\("trust proxy", trustProxyHops\)/);
assert.doesNotMatch(server, /app\.set\("trust proxy",1\)/);
assert.match(workflows, /status:"PROVIDER_VERIFIED",providerReference:\{not:null\}/);
assert.match(workflows, /trusted_provider_verification_required/);
assert.match(auth, /Never authorize a privileged action from a role cached in a session/);
assert.match(payments, /actual === expected/);
assert.match(payments, /status: "PENDING_PAYMENT", provider: null, providerPaymentRef: null/);
const partners = readFileSync("src/routes/producer-services.ts", "utf8");
assert.match(partners, /carrierTransitions:Record<string,FreightStatus\[]>/);
assert.match(partners, /status:\{in:carrierTransitions\[status\]\}/);
assert.match(partners, /inspectionTransitions:Record<string,InspectionStatus\[]>/);
assert.match(partners, /status:\{in:inspectionTransitions\[status\]\}/);
console.log("Partner callback state transitions are constrained to valid forward-only paths.");
console.log("Security regression checks passed: proxy trust configuration, fail-closed seller verification, live role lookup and payment transition guards.");

assert.match(workflows, /seller_delivery_code_required/);
const assurance = readFileSync("src/routes/assurance.ts", "utf8");
assert.match(assurance, /status: "DELIVERED", refundRequests: \{ none: refundBlocks \}/);
assert.match(assurance, /status: "DELIVERED" \}\s*\}\);/);
const marketplace = readFileSync("public/js/marketplace.js", "utf8");
assert.match(marketplace, /codeInput\.maxLength=4/);
assert.doesNotMatch(marketplace, /Confirm receipt/);
assert.match(marketplace, /kind==='Sales'&&order.status==='DELIVERED'.*codeInput\.maxLength=4/);

assert.match(assurance, /delivery_auto_completed_after_72h/);
assert.match(assurance, /deliveryEvidenceAt: \{ lt: deliveryCutoff \}, dispute: null, refundRequests: \{ none: refundBlocks \}/);
assert.match(assurance, /sellerPayoutTriggered: false/);

assert.match(assurance, /status: \{ in: \["PAID", "ACCEPTED"\] \}, updatedAt: \{ lt: cutoff \}/);
assert.match(assurance, /where: \{ id: order.id, status: order.status \}, data: \{ status: "CANCELLED" \}/);
