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

assert.match(workflows, /refund_request_must_be_resolved_first/);
assert.match(workflows, /refundRequests:\{none:\{status:\{in:\["REQUESTED","UNDER_REVIEW","APPROVED","PROCESSING"\]\}\}\}/);
const producerServices = readFileSync("src/routes/producer-services.ts", "utf8");
assert.match(producerServices, /\/admin\/operations-queues/);
assert.match(producerServices, /coldChainUnassigned/);
const authRoutes = readFileSync("src/routes/auth.ts", "utf8");
assert.match(authRoutes, /current_password_invalid/);
assert.match(authRoutes, /account_password_changed/);
assert.match(authRoutes, /req\.session\.regenerate/);
const adminJs = readFileSync("public/js/admin.js", "utf8");
assert.match(adminJs, /renderOperationsQueues/);
assert.match(adminJs, /Assign carrier/);
assert.match(adminJs, /Assign inspector/);

assert.match(workflows, /providerRefundRef:true/);
assert.match(workflows, /Cache-Control","no-store, private/);

assert.match(workflows, /res\.json\(jsonSafe\(\{sellers,listings,disputes,refunds,payouts,risks,reviews\}\)\)/);
assert.match(workflows, /PROCESSING"\]\}\},include:\{order:\{select:/);
const assuranceSource = readFileSync("src/routes/assurance.ts", "utf8");
assert.match(assuranceSource, /router\.post\("\/admin\/money\/:kind\/:id\/done", \.\.\.owner/);
assert.match(adminJs, /Submit Flutterwave refund/);

const flutterwaveClient = readFileSync("src/flutterwave-client.ts", "utf8");
assert.match(flutterwaveClient, /callbackurl/);
assert.match(flutterwaveClient, /\/refunds\//);
assert.match(workflows, /provider-reconcile/);
assert.match(adminJs, /Check provider status/);

assert.match(payments, /isV3RefundWebhook/);
assert.match(payments, /AmountRefunded/);
assert.match(flutterwaveClient, /amountMinor % 100n/);
assert.match(flutterwaveClient, /callbackurl/);

assert.match(workflows, /provider-reference/);
assert.match(adminJs, /Record provider refund ID/);
assert.match(workflows, /submission-uncertain/);

const messageRoutes = readFileSync("src/routes/messages.ts", "utf8");
const messageClient = readFileSync("public/js/messages.js", "utf8");
assert.match(messageRoutes, /router\.get\("\/conversations\/:id\/events", requireAuth/);
assert.match(messageRoutes, /text\/event-stream/);
assert.match(messageRoutes, /participantWhere\(userId\)/);
assert.match(messageRoutes, /Cache-Control.*no-cache, no-store/);
assert.match(messageClient, /new EventSource\('\/api\/messages\/conversations\//);
assert.match(messageClient, /liveStream\.addEventListener\('message'/);
console.log("Realtime messaging checks passed: authenticated participant-only event stream and browser subscription.");

assert.match(messageRoutes, /const activeEventStreams = new Map<string, number>\(\)/);
assert.match(messageRoutes, /activeCount >= 3/);
assert.match(messageRoutes, /too_many_message_streams/);
assert.match(messageRoutes, /const stopStream = \(\) =>/);
assert.match(messageRoutes, /releaseStream\(\)/);
console.log("Realtime messaging resource checks passed: per-user stream cap and cleanup.");

const notificationSource = readFileSync("src/routes/producer-services.ts", "utf8");
assert.match(notificationSource, /WHATSAPP_PROVIDER === "meta_cloud"/);
assert.ok(notificationSource.includes("https://graph.facebook.com/"));
assert.match(notificationSource, /WHATSAPP_PHONE_NUMBER_ID/);
assert.match(notificationSource, /WHATSAPP_TEMPLATE_MAP/);
assert.match(notificationSource, /whatsapp_approved_template_missing/);
assert.match(notificationSource, /whatsapp_template_language_required/);
assert.match(notificationSource, /seller\.notificationsOptIn/);
console.log("WhatsApp provider checks passed: Meta Cloud API requires configured approved templates and seller opt-in.");

assert.doesNotMatch(messageClient, /liveStream\.onerror/);
console.log("Realtime messaging reconnect check passed: native EventSource retry remains enabled.");

assert.match(messageRoutes, /res\.on\("close", stopStream\)/);
assert.doesNotMatch(messageRoutes, /req\.on\("close", stopStream\)/);
console.log("SSE lifecycle check passed: response close owns stream cleanup.");

assert.match(producerServices, /partner_due_diligence_incomplete/);
assert.match(producerServices, /operational_partner_due_diligence_recorded/);
assert.match(producerServices, /legalEntityVerifiedAt/);
assert.match(producerServices, /pilotPassedAt/);
assert.match(adminJs, /Record due diligence/);
assert.match(adminJs, /Due diligence:/);
console.log("Operational partner activation checks passed: evidence checklist and admin controls are required.");

const serverForE2e = readFileSync("src/server.ts", "utf8");
assert.match(serverForE2e, /app\.get\("\/api\/e2e\/run"/);
assert.match(serverForE2e, /req\.query\.token/);
assert.doesNotMatch(serverForE2e, /app\.get\("\/api\/e2e\/run\/:token"/);
console.log("Staging runner token check passed: encoded query token avoids path-segment parsing issues.");
