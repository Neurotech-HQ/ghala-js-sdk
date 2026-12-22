# Changelog

This project follows [semantic versioning](https://semver.org).

## 0.1.0

First release.

- A base URL that is not https is refused, except for localhost.
- A key with a space, a newline or another character that could break a header is refused.
- An answer larger than 10 MB is refused with `response_too_large`.
- Typed answers (`SendResult`, `Message`, `Contact`, ...) with `meta` for request id, replay flag and rate limit.
- Messages: send on any channel, get, list and walk every page, list templates.
- One-time codes: send, resend, verify.
- Contacts: create or merge, import, get, list, update, delete.
- Wallet: balance and ledger.
- Webhook signature check.
- ESM, CommonJS and type declarations, with no runtime dependencies.
- Spec snapshot, a drift check against the monorepo's `openapi.yaml`, an offline contract test and a compile-time check against the generated types.
- Sandbox tests for sends, replays, errors, contacts, OTP and the wallet.
- Idempotency key on every send, reused on retry.
- Errors by `errorCode` and `retryable`, retries only when safe.
