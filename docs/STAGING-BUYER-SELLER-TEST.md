# ONE MARKET — staging buyer/seller journey

## Important isolation rule

Do not run the E2E seed script against the live ONE MARKET database. It creates a verified test seller, a buyer, a test listing and a no-payment pilot order. Use a separate, disposable staging PostgreSQL database and a separate Render staging service.

The Render workspace currently contains only the live/demo web service. The existing Neon project has a separate empty database named `one_market_e2e` on the existing `main` branch, with a dedicated least-privilege application role `one_market_e2e_app`. It contains no production-data clone. This gives database-level separation, but it still shares the Neon project/branch compute and quota with the demo database; it is not a separate Neon project or compute. A production-data clone is not acceptable for E2E testing because it would copy customer/seller personal data. A separate free Render web service still needs to be created and configured.

## Seed two test accounts and one order

On the staging service/database only, set:

- `E2E_STAGING_DATABASE=true`
- `E2E_BUYER_EMAIL=buyer@one-market-e2e.invalid`
- `E2E_BUYER_PASSWORD` to a unique test-only password (12+ characters)
- `E2E_SELLER_EMAIL=seller@one-market-e2e.invalid`
- `E2E_SELLER_PASSWORD` to a different test-only password (12+ characters)

Run:

```sh
npm run seed:e2e
```

The script refuses to run unless `E2E_STAGING_DATABASE=true`. It creates/updates the two isolated test accounts, creates a verified test-only seller profile, then creates a disposable `PILOT_NO_PAYMENT` order. It prints the new order ID.

## Staging Render configuration

Create a separate free Render web service for this repository. Do not repoint the live service to the E2E database. Use the Render dashboard because the database connection strings and generated application secrets must be entered directly into the secret environment-variable form; do not paste them into chat, GitHub issues or source files. Choose the Free plan and Singapore region (to keep the staging app close to the existing Neon compute). Use:

- Build command: `npm ci --no-audit --no-fund && npx prisma migrate deploy && npm run build && npm run seed:e2e`
- Start command: `npm start`
- Health check: `/api/health/ready`
- `DATABASE_URL`: Neon connection string for database `one_market_e2e`, role `one_market_e2e_app`.
- `DIRECT_URL`: Neon owner connection string for database `one_market_e2e` (used by Prisma migrations only). Obtain both URLs from Neon Dashboard → project `one-market-demo` → branch `main` → database `one_market_e2e`; use role `one_market_e2e_app` for `DATABASE_URL` and owner role `onemarket` for `DIRECT_URL`. Do not use the production database `onemarket` as the database name.
- `APP_ORIGIN`: exact staging Render URL.
- `ONE_MARKET_STAGING=true`, `RATE_LIMIT_MODE=memory`, `PAYMENT_PROVIDER=disabled`, `E2E_STAGING_DATABASE=true`.
- `E2E_BUYER_EMAIL`, `E2E_BUYER_PASSWORD`, `E2E_SELLER_EMAIL`, `E2E_SELLER_PASSWORD` as above.
- `E2E_ORDER_ID=one-market-e2e-order`.
- `E2E_RUN_SECRET`: a fresh random secret used once to trigger the staging-only runner.
- `TRUST_PROXY_HOPS=1` for Render's HTTPS proxy.

The memory rate limiter is accepted only when the explicit staging flag is set and payments are disabled. Do not set these staging flags on the live service.

## Run the full journey

After the staging deployment is live, call the one-time staging runner at:

`https://YOUR-STAGING-HOST/api/e2e/run/YOUR_E2E_RUN_SECRET`

It runs the same `npm run smoke:journeys` test from the staging service and returns a pass/fail summary. The runner records a one-time audit marker and rejects a second run. Remove `E2E_RUN_SECRET` after the run. Alternatively, from a shell attached to the staging service, set `E2E_BASE_URL` to the staging URL and run `npm run smoke:journeys` directly.

The test logs in separately as buyer and seller, checks account separation and order visibility, proves the buyer cannot invoke a seller-only action, then exercises seller acceptance, dispatch, delivery marking, buyer receipt-code retrieval and seller code redemption. It finally checks both account views show the order as completed.

This test is a **no-payment pilot simulation**. It does not call a payment provider, refund an actual transaction, transfer seller funds, dispatch a real carrier or represent an actual delivery.

## Teardown

After collecting the test result, destroy the dedicated staging database and service using their dashboards. Do not delete or truncate records from the production database to clean up E2E tests.


## Current provisioning status

- [x] Dedicated empty database `one_market_e2e` created; it is separate from the production database `onemarket`.
- [x] Dedicated `one_market_e2e_app` role verified to connect to the E2E database and use the public schema.
- [ ] Separate Render Free web service not yet created. The Render integration cannot safely transfer database passwords and generated application secrets into a new service, so the owner must enter these values directly in Render's environment settings.
- [ ] Staging build, seed and buyer/seller journey remain unrun until that service is configured.

After the service is created, verify its name/URL and set `APP_ORIGIN` to that exact origin before the first successful boot. Generate fresh, unique values for `SESSION_SECRET`, `E2E_BUYER_PASSWORD`, `E2E_SELLER_PASSWORD` and `E2E_RUN_SECRET` in a password manager. Never reuse production secrets or passwords.
