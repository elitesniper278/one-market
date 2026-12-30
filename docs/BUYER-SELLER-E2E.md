# Buyer and seller journey smoke test

The script `npm run smoke:journeys` verifies that two independent authenticated accounts can see the same test order from their correct sides and that the buyer cannot invoke a seller-only action.

Run this only against a dedicated test/staging environment with test accounts and a non-production test order.

Required environment variables:

- `E2E_BASE_URL`: staging application origin.
- `E2E_BUYER_EMAIL` / `E2E_BUYER_PASSWORD`: buyer test account.
- `E2E_SELLER_EMAIL` / `E2E_SELLER_PASSWORD`: separate seller test account with an onboarded seller profile.
- `E2E_ORDER_ID`: an existing test order where the buyer and seller accounts above are the two participants.

Example:

```sh
E2E_BASE_URL=https://your-staging-host.example \
E2E_BUYER_EMAIL=buyer-test@example.invalid \
E2E_BUYER_PASSWORD='use-a-test-only-secret' \
E2E_SELLER_EMAIL=seller-test@example.invalid \
E2E_SELLER_PASSWORD='use-a-different-test-only-secret' \
E2E_ORDER_ID=your-test-order-id \
npm run smoke:journeys
```

The script logs in through the normal CSRF-protected browser API, checks distinct account IDs, checks buyer and seller order-list scoping, verifies seller-only inquiry access, and asserts that the buyer receives 404 when attempting to accept the seller's order.

It does **not** create orders, collect money, dispatch goods, confirm delivery, or issue refunds. It does not use live payment credentials. A full checkout-to-delivery simulation must be performed separately in provider sandbox with dedicated test listings and controlled test fixtures.
