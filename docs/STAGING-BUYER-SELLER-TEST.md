# ONE MARKET — staging buyer/seller journey

## Important isolation rule

Do not run the E2E seed script against the live ONE MARKET database. It creates a verified test seller, a buyer, a test listing and a no-payment pilot order. Use a separate, disposable staging PostgreSQL database and a separate Render staging service.

The current Render workspace contains only the live/demo web service and the Neon project contains only its main branch. A production-data clone is not an acceptable E2E database because it would copy customer/seller personal data. A new staging database/service must be provisioned separately and its pricing/quota confirmed before use.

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

## Run the full journey

Set `E2E_BASE_URL` to the staging URL and `E2E_ORDER_ID` to the printed ID, keeping the two test account credentials above. Then run:

```sh
npm run smoke:journeys
```

The test logs in separately as buyer and seller, checks account separation and order visibility, proves the buyer cannot invoke a seller-only action, then exercises seller acceptance, dispatch, delivery marking, buyer receipt-code retrieval and seller code redemption. It finally checks both account views show the order as completed.

This test is a **no-payment pilot simulation**. It does not call a payment provider, refund an actual transaction, transfer seller funds, dispatch a real carrier or represent an actual delivery.

## Teardown

After collecting the test result, destroy the dedicated staging database and service using their dashboards. Do not delete or truncate records from the production database to clean up E2E tests.
