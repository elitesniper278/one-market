const rawBase = process.env.LIVE_BASE_URL || "https://one-market-kenya-demo-20261229.onrender.com";
const base = rawBase.endsWith("/") ? rawBase.slice(0, -1) : rawBase;
async function request(path, options = {}) {
  let lastError;
  for (let attempt = 1; attempt <= 6; attempt++) {
    try {
      const response = await fetch(base + path, { ...options, signal: AbortSignal.timeout(30000) });
      if (response.ok) return response;
      if (![502, 503, 504].includes(response.status) || attempt === 6) {
        throw new Error(`${path} returned HTTP ${response.status}`);
      }
      lastError = new Error(`${path} temporarily returned HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
      if (attempt === 6 || (error instanceof Error && !/fetch failed|temporarily returned|timeout/i.test(error.message))) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, 5000));
  }
  throw lastError || new Error(`${path} did not become ready`);
}
const health = await (await request("/api/health/ready")).json();
if (!health.ok || health.dependencies?.database !== "ready" || health.dependencies?.rateLimitCache !== "redis-ready") {
  throw new Error("Readiness endpoint did not confirm database and Redis availability");
}
console.log("PASS live readiness: database + rate-limit Redis");
const config = await (await request("/api/config")).json();
if (config.launchCountry !== "KE" || config.launchCurrency !== "KES" || config.livePaymentsEnabled !== false || config.paymentProvider !== "disabled") {
  throw new Error("Public launch configuration is not safely disabled for payments");
}
console.log("PASS launch config: Kenya/KES and payments safely disabled");
const home = await request("/");
const html = await home.text();
if (!html.toLowerCase().includes("<html")) throw new Error("Home page did not return HTML");
console.log("PASS public homepage");
const csrfResponse = await request("/api/security/csrf");
const first = await csrfResponse.json();
const cookies = csrfResponse.headers.getSetCookie?.() || [];
const sessionCookie = cookies.map(value => value.split(";")[0]).find(value => value.startsWith("om.sid="));
if (!first.csrfToken || !sessionCookie) throw new Error("CSRF/session cookie was not issued");
const second = await (await request("/api/security/csrf", { headers: { Cookie: sessionCookie } })).json();
if (second.csrfToken !== first.csrfToken) throw new Error("Session did not persist between requests");
console.log("PASS PostgreSQL-backed anonymous session persists across requests");

const protectedChecks = [
  ["seller onboarding", "POST", "/api/marketplace/seller/apply"],
  ["product listing", "POST", "/api/marketplace/listings"],
  ["order creation", "POST", "/api/payments/orders/request"],
  ["delivery-code access", "GET", "/api/assurance/orders/smoke-test/delivery-code"],
  ["admin controls", "GET", "/api/assurance/admin/weekly-summary"]
];
for (const [label, method, path] of protectedChecks) {
  const response = await fetch(base + path, {
    method,
    headers: {
      Cookie: sessionCookie,
      Origin: base,
      "Content-Type": "application/json",
      ...(method === "POST" ? { "X-CSRF-Token": first.csrfToken } : {})
    },
    ...(method === "POST" ? { body: "{}" } : {}),
    signal: AbortSignal.timeout(30000)
  });
  if (response.status !== 401) throw new Error(`${label} should reject unauthenticated access; got HTTP ${response.status}`);
  console.log(`PASS unauthenticated ${label} is rejected`);
}
