# Safaricom Daraja M-Pesa sandbox integration

## Current state
The Daraja client is sandbox-only and cannot run in production mode. The default payment setting remains disabled. Do not change it until a Daraja sandbox app exists and the simulator tests pass. This integration does not provide escrow, seller split settlement, refunds or payouts.

## Required sandbox credentials
Create an account at https://developer.safaricom.co.ke/, create a sandbox app with the Lipa na M-Pesa Online / M-Pesa Express API, then retrieve the Consumer Key and Consumer Secret. Safaricom supplies the sandbox passkey/test values in the portal. The sandbox shortcode for STK Push is 174379.

Configure these as private Render environment variables (never commit or paste secrets into chat):
- PAYMENT_PROVIDER=daraja (only for a controlled sandbox test)
- DARAJA_ENV=sandbox
- DARAJA_CONSUMER_KEY
- DARAJA_CONSUMER_SECRET
- DARAJA_SHORTCODE=174379
- DARAJA_PASSKEY
- DARAJA_CALLBACK_TOKEN (long random secret)
- DARAJA_ALLOWED_IPS (the current Safaricom callback IP allowlist, comma-separated, verified against the official portal documentation)

The callback URL must be public HTTPS. The callback route also checks the unguessable callback token supplied as a query parameter and configured source IP allowlist. If the deployment proxy does not preserve the actual Safaricom source IP, callbacks must remain disabled until a trusted edge allowlist is configured.

## Test sequence
1. Use Daraja's logged-in simulator and sandbox test phone numbers only.
2. Verify OAuth token acquisition and STK push initiation.
3. Verify accepted, cancelled, timed-out, insufficient-funds and malformed callback cases.
4. Verify duplicate callbacks are idempotent; wrong amount and untrusted source IP are rejected. Unknown checkout IDs are acknowledged without changing an order.
5. Confirm the callback amount and M-Pesa receipt match the stored attempt. Independently reconcile sandbox records during testing.
6. Keep production mode unsupported until Safaricom issues live credentials and the marketplace collection/settlement model is approved in writing.

Official references:
- Daraja portal: https://developer.safaricom.co.ke/
- M-Pesa Express simulator/API: https://developer.safaricom.co.ke/apis/MpesaExpressSimulate
- Daraja FAQ and sandbox shortcode: https://developer.safaricom.co.ke/faqs
