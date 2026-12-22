# Ghala JavaScript SDK

The official JavaScript and TypeScript library for [Ghala](https://ghala.io): send SMS and WhatsApp messages, send and check one-time codes, manage contacts, read your wallet, and verify webhooks.

No runtime dependencies. Ships ESM, CommonJS and types.

> **Keep your key on the server.** A Ghala key must never go to a browser, a mobile app or a public repository. Read it from `GHALA_KEY`. If it leaks, revoke it in the dashboard and make a new one. See [SECURITY.md](SECURITY.md).

## Install

```bash
npm install @ghala/sdk
```

Needs Node 18 or newer. Use it on your server: a Ghala key must never reach a browser.

## Your first message

Create an API key in the Ghala dashboard. Start with a **test key** (`ghala_test_...`): it costs nothing. Keep the key in your environment, never in code.

> **A test key can still reach a real phone.** When Ghala's real sandbox is on, SMS and WhatsApp sent with a test key are delivered, within the sandbox caps. Send only to a number you own.

```bash
export GHALA_KEY=ghala_test_...
```

```ts
import { Ghala } from "@ghala/sdk";

const ghala = new Ghala(); // reads GHALA_KEY

const result = await ghala.messages.send(
  { channel: "sms", from: "MYSHOP", to: "255712345678", text: "Your order 1042 is ready." },
  { idempotencyKey: "order-1042-ready" },
);

console.log(result.jobId);
```

The example uses `import` and top-level `await`, so save it as `send.mjs` (or set `"type": "module"` in `package.json`) and run `node send.mjs`. With CommonJS: `const { Ghala } = require("@ghala/sdk");`. In TypeScript, install Node's types too: `npm install -D typescript @types/node`.

`from` is a sender ID your workspace has approved. `MYSHOP` stands for yours: an unapproved sender is refused with `sender_id_not_approved`. `GhalaTest` works with a test key.

Swap in a `ghala_live_...` key when you are ready to send for real. Test keys and live keys use the same code.

## Sending

`messages.send()` is one call for every channel. `to` is one number or a list of up to 1,000. `type` is `text` when you give `text`, and `template` when you give `template`.

```ts
// WhatsApp template
await ghala.messages.send(
  {
    channel: "whatsapp",
    to: ["255712345678", "255754000111"],
    template: { name: "order_update", language: "en", params: ["Customer name", "1042"] },
  },
  { idempotencyKey: "order-update-batch-7" },
);
```

The answer is a `SendResult`: `jobId`, `status`, the `messages` created, `chargedMinor`, and any number that was `invalid`, `suppressed` or a `duplicate`. Money is in minor units, in fields that end `Minor`.

Read messages back:

```ts
const message = await ghala.messages.get(id);
message.status; // queued, sent, delivered, read, failed ...

for await (const message of ghala.messages.each({ status: "failed" })) {
  // every match, across pages, one request per page
}
```

### Names

Parameters take camelCase or the API's snake_case at the top level (`ttlSeconds` or `ttl_seconds`). Answers are camelCase. Anything nested, such as `attributes` or a template, is sent exactly as you give it.

### Answers

Every call answers with a typed object: `SendResult`, `Message`, `Contact`, `OtpSent`, `OtpVerified`, `WalletBalance`, `LedgerEntry`. Each carries two hidden properties that stay out of `console.log` and `JSON.stringify`:

```ts
result.raw;  // everything the API sent, in its own names, including fields this SDK has no property for yet
result.meta; // { status, requestId, idempotencyKey, replayed, rateLimit }
```

`requestId` is what to quote to support. `replayed` is true when Ghala answered from an earlier call with the same key and sent nothing new. `rateLimit` holds `limit`, `remaining` and `resetsAt`.

### Idempotency

Every send carries an `Idempotency-Key`. Pass one tied to what you are sending for, such as `order-1042-ready`, and a retry of the same request never sends twice, even from another process. Ghala keeps a key for 24 hours. If you pass none, the SDK makes one and reuses it on its own retries. A key is 1 to 255 visible ASCII characters.

A key reused with a different body fails with `idempotency_key_reused`.

## One-time codes

```ts
const sent = await ghala.otp.send({
  identifier: "255712345678",
  channels: ["whatsapp", "sms"],
  purpose: "login",
});

// Later, when the person types the code:
const checked = await ghala.otp.verify({ otpId: sent.otpId, code: "482913" });
checked.verified; // true
```

A wrong, expired or used code throws a `GhalaError` with the code `invalid_code`. Five wrong codes end the request.

## Contacts and wallet

```ts
const contact = await ghala.contacts.create({ phone: "255712345678", name: "Customer name" }); // creates or merges
contact.wasCreated; // false when it merged into an existing contact
await ghala.contacts.get(id);
await ghala.contacts.update(id, { phone: "255712345678", name: "New name" });
await ghala.contacts.delete(id);
await ghala.contacts.import({ contacts: [{ phone: "255712345678" }] });

const balance = await ghala.wallet.balance();
balance.availableMinor;
```

Lists answer a `Page`. Iterate it with `for await` to walk every page, or call `page.nextPage()` yourself.

## Errors

Every failure is a `GhalaError`. Branch on the code, not on the message.

```ts
import { GhalaError } from "@ghala/sdk";

try {
  await ghala.messages.send(params, { idempotencyKey: key });
} catch (error) {
  if (error instanceof GhalaError) {
    error.errorCode;      // "insufficient_funds", "rate_limited", "unknown_field", ...
    error.status;         // HTTP status, 0 when nothing came back
    error.retryable;      // true only when trying again can help
    error.field;          // the field at fault, when there is one
    error.requestId;      // quote this to support
    error.retryAfter;     // seconds, on a rate limit
    error.rateLimit;      // limit, remaining and reset time, when Ghala sent them
  }
}
```

`GhalaAuthenticationError` (401, 403) and `GhalaRateLimitError` (429) are subclasses. A network failure has the code `network_error`, a timeout `timeout`, and a call you aborted `aborted`.

The SDK retries by itself, up to `maxRetries` times (default 2), only when `retryable` is true, only when the call is safe to repeat (a read, or a write with an idempotency key), and waits for `Retry-After`. It never retries `provider_unavailable`: the provider may already have taken the message, so look it up with `messages.get()` or `messages.list()` before sending again.

## Webhooks

Ghala signs every delivery. Verify it before you trust it, using the exact bytes you received.

```ts
import express from "express";
import { verifyWebhook } from "@ghala/sdk";

app.post("/webhooks/ghala", express.raw({ type: "application/json" }), (req, res) => {
  const event = verifyWebhook({
    rawBody: req.body,
    headers: req.headers,
    secret: process.env.GHALA_WEBHOOK_SECRET!,
  });

  if (event.type === "message.delivered") {
    // event.id is the message id
  }
  res.sendStatus(204);
});
```

A bad signature, or a delivery older than 5 minutes, throws a `GhalaWebhookVerificationError`. Answer with a `2xx` fast. A delivery is retried, and `event.deliveryId` stays the same across retries, so dedupe on it.

Do not parse and re-stringify the JSON before you verify: the bytes change and the signature fails.

## Options

| Option | Default | |
|---|---|---|
| `apiKey` | `GHALA_KEY` | A `ghala_test_` or `ghala_live_` key. |
| `baseUrl` | `https://api.ghala.io` | Or set `GHALA_API_URL`. Must be https, so the key never travels in clear text. `http://localhost` is allowed for local tests. |
| `timeoutMs` | `30000` | How long to wait for an answer. |
| `maxRetries` | `2` | `0` turns retries off. |
| `fetch` | global `fetch` | Your own, for tests or a proxy. |

```ts
const ghala = new Ghala({ apiKey: "ghala_test_...", timeoutMs: 10_000, maxRetries: 1 });
```

Pass `{ signal }` as a call option to cancel a request. The key is never logged, and it is hidden from `console.log` and `JSON.stringify`.

## Tests

```bash
npm ci
npm run lint
npm run typecheck
npm test
```

The tests under `tests/` run offline against a fake `fetch`. To also run `tests/sandbox.test.ts` against the real API, set:

- `GHALA_TEST_KEY`: a `ghala_test_` key. A live key is refused.
- `GHALA_TEST_PHONE`: a number you own. With Ghala's real sandbox on, SMS and WhatsApp from a test key really go out, so never use a customer's number.
- `GHALA_TEST_FROM`: the sender ID, `GhalaTest` by default.

```bash
GHALA_TEST_KEY=ghala_test_... GHALA_TEST_PHONE=2557... npm run test:sandbox
```

Nothing is charged to you. A sandbox cap, a paused sandbox, or a key without the needed scope skips the test instead of failing it.

### Staying in step with the API

`spec/ghala.snapshot.json` records the operations and answer shapes this SDK was built against, taken from `openapi.yaml` in the monorepo. `tests/spec-contract.test.ts` checks, offline, that every covered operation calls the method and path the spec gives, and that every field of a typed answer is either typed or listed as raw only in `spec/operations.json`. `spec/api.ts` is generated by `npm run generate` from the same file and is only used by `npm run typecheck`, to check that the request types name fields the spec has. It is not shipped.

To compare with the live spec (needs Python and `pip install pyyaml`):

```bash
python3 scripts/sync-spec.py path/to/openapi.yaml            # reports drift, exits 1 when there is some
python3 scripts/sync-spec.py path/to/openapi.yaml --write    # refreshes the snapshot once the SDK follows
SPEC=path/to/openapi.yaml npm run generate                   # refreshes spec/api.ts
```

The `Spec drift` workflow runs this every Monday and on changes to the SDK.

## Help

- Docs: https://docs.ghala.io
- Bugs and ideas: open an issue on this repository
- See [CONTRIBUTING.md](CONTRIBUTING.md) and [CHANGELOG.md](CHANGELOG.md)

## License

MIT. See [LICENSE](LICENSE).
