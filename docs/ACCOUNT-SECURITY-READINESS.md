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

## Why lost-password recovery remains disabled

A secure reset needs a recovery destination that has already been verified and can be proven to belong to the account. The current account schema has no verified phone timestamp or verified-email delivery workflow, and the deployment has no configured email/SMS recovery sender. The phone number supplied at registration is not proof of ownership.

Do not send reset links or OTPs to unverified contact details. Do not let an administrator reset an account based only on a caller's name, email address or order history.

## Required before lost-password recovery can launch

1. Verify an email address or mobile number before allowing it to become a recovery factor.
2. Add single-use, short-lived, hashed reset challenges with attempt limits, expiry and replay protection.
3. Use a contracted delivery provider, approved templates and abuse/rate limits; never log OTPs or reset tokens.
4. Invalidate all existing sessions after a successful reset, not just the current browser session.
5. Notify the account's previously verified channels after recovery and provide a way to report an unauthorized reset.
6. Add MFA or passkeys for administrators and sensitive money operations.
7. Add tested recovery, enumeration, brute-force, replay, race-condition and session-revocation cases.

Until these controls and a verified sender are deployed, accounts whose owners have lost their password require a separately verified support process; automated reset is not available.
