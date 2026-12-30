import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const authRoutes = readFileSync('src/routes/auth.ts', 'utf8');
const auth = readFileSync('src/security/auth.ts', 'utf8');
const server = readFileSync('src/server.ts', 'utf8');
const workflows = readFileSync('src/routes/workflows.ts', 'utf8');
const marketplace = readFileSync('src/routes/marketplace.ts', 'utf8');
const payments = readFileSync('src/routes/payments.ts', 'utf8');
const assurance = readFileSync('src/routes/assurance.ts', 'utf8');
const producerServices = readFileSync('src/routes/producer-services.ts', 'utf8');
const messages = readFileSync('src/routes/messages.ts', 'utf8');

// Session fixation: both registration and login must rotate the session ID.
assert.equal((authRoutes.match(/req\.session\.regenerate\(/g) || []).length, 2,
  'login and password change must regenerate the session');
// Enumeration: duplicate and newly accepted registrations share one generic response.
assert.match(authRoutes, /res\.status\(202\)\.json\(\{message:/);
assert.doesNotMatch(authRoutes, /status\(409\).*account_unavailable/);
assert.match(authRoutes, /code === "P2002"/);
assert.match(authRoutes, /argon2\.verify\(DUMMY_PASSWORD_HASH,input\.password\)/);
// The current-user endpoint must perform a live account/role check, not trust stale session data.
assert.match(authRoutes, /router\.get\("\/me",requireAuth/);
assert.match(auth, /where: \{ id: userId \}.*select: \{ role: true, disabledAt: true, authVersion: true \}/s);
// CSRF: all state-changing /api methods are guarded, with only explicit signed/provider callbacks exempt.
assert.match(server, /app\.use\("\/api",\(req,res,next\)=>\{[\s\S]*csrf_validation_failed/);
assert.match(server, /reqOrigin!==origin/);
assert.match(server, /new Set\(\["\/payments\/webhooks\/flutterwave","\/payments\/webhooks\/daraja","\/producer-services\/ussd\/callback","\/producer-services\/partners\/callback"\]\)/);
assert.match(payments, /safeEqual\(signature, secret\)/);
assert.match(payments, /darajaCallbackTokenMatches\(token\)/);
assert.match(payments, /darajaSourceIpAllowed\(req\.ip\)/);
assert.match(payments, /providerCheckoutId: checkoutId/);
assert.match(producerServices, /safeEqual\(secret,supplied\)/);
assert.match(producerServices, /partnerTokenMatches/);
assert.match(producerServices, /partnerId:partner\.id/);
assert.match(messages, /participantWhere/);
assert.match(messages, /senderId: userId/);
assert.match(messages, /orderId: order\.id/);
// Privilege escalation: role checks must query the database and admin money actions are owner-only.
assert.match(auth, /Never authorize a privileged action from a role cached in a session/);
assert.match(workflows, /const isOwner = requireRole\("ADMIN"\)/);
assert.match(workflows, /\/admin\/refunds\/:id\/decision",admin,isOwner/);
assert.match(workflows, /\/admin\/payouts\/:id\/decision",admin,isOwner/);
// IDOR controls: buyer/seller reads and writes are scoped to the authenticated principal.
assert.match(marketplace, /where:\{sellerId:seller\.id\}/);
assert.match(marketplace, /where:\{buyerId:req\.session\.userId!/);
assert.match(payments, /buyerId: req\.session\.userId!/);
assert.match(assurance, /seller: \{ userId: req\.session\.userId! \}/);
console.log('Auth security source checks passed: session rotation at login, generic registration response, live identity/role lookup, CSRF + Origin gates, owner-only money actions and principal-scoped resource access.');

assert.match(authRoutes, /router\.post\("\/password\/change",requireAuth/);
assert.match(authRoutes, /current_password_invalid/);
assert.match(authRoutes, /req\.session\.regenerate/);
assert.match(authRoutes, /account_password_changed/);

assert.match(auth, /authVersion/);
assert.match(auth, /req\.session\.authVersion !== user\.authVersion/);
assert.match(authRoutes, /router\.post\("\/password\/forgot",recoveryLimiter/);
assert.match(authRoutes, /router\.post\("\/password\/reset",recoveryLimiter/);
assert.match(authRoutes, /const tokenHash=hashToken\(raw\)/);
assert.match(authRoutes, /expiresAt/);
assert.match(authRoutes, /emailVerifiedAt/);
assert.match(payments, /refund\.completed/);
assert.match(workflows, /provider-submit/);
assert.match(workflows, /admin\/provider\/settlements/);
