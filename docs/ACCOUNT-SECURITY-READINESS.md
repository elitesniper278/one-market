# ONE MARKET — account security and recovery readiness

**Review date:** 30 December 2026

## Implemented safeguards

- Passwords are hashed with Argon2id.
- Login errors use a generic invalid-credentials response.
- Registration responses do not disclose whether an email already exists.
- Login is rate-limited per account and IP using Redis; the API fails closed if the rate-limit service is unavailable.
- State-changing browser requests require a session-bound CSRF token and same-origin validation.
- Login and password change rotate the session identifier.
- Current account/role status is read from PostgreSQL for protected requests; disabled accounts are rejected.
- Risk flags and admin review actions are available for operations staff.
- Admin money decisions are owner-only and audited.

## Password change

Authenticated users can call `POST /api/auth/password/change` with `currentPassword` and a new password of at least 12 characters. The route verifies the current password, hashes the new password with Argon2id, writes an audit event, rotates the session and returns a no-store response.

This is **password change**, not lost-password recovery.

## Verified-email recovery implemented; sender setup pending

The code now includes:
- Authenticated email-verification request and one-time confirmation endpoints.
- Password-reset request with a generic response to avoid account enumeration.
- 256-bit random reset/verification tokens; only SHA-256 hashes are stored.
- 30-minute expiry, one-time use and superseding of older outstanding tokens.
- Rate limiting on verification and recovery endpoints.
- Argon2id password hashing and audit events.
- `authVersion` session invalidation: a successful reset revokes all existing sessions; password change rotates the current session and invalidates other sessions.
- User-facing verification and reset pages, plus a recovery link on the marketplace.

Email is sent through the Resend HTTP API. The live service still has no `RESEND_API_KEY` or `AUTH_EMAIL_FROM` configured, and no verified sending domain is recorded. To activate it, verify a domain in Resend, create a restricted API key, then add `RESEND_API_KEY` and `AUTH_EMAIL_FROM` to the Render service environment. Never put the key in source control or browser code. After deploying those settings, sign in to the marketplace and choose **Send email verification link**. Password recovery is only enabled for accounts whose email has been verified.

The phone number entered at registration is not considered verified. SMS recovery remains disabled until a provider, sender ID, consent process and phone-verification flow are approved. Do not send recovery codes to unverified phone numbers.

## Remaining security work

1. Configure and verify the Resend sender domain and run end-to-end verification/reset tests using dedicated test accounts.
2. Add MFA or passkeys for administrators and sensitive money operations.
3. Add a security notification to a previously verified channel after a password reset, once delivery configuration is active.
4. Run recovery enumeration, brute-force, replay, expiry, concurrent-use and session-revocation tests in staging.
