import { createHmac, timingSafeEqual } from "node:crypto";
import { GhalaWebhookVerificationError, isRecord } from "./errors.js";

export type HeadersLike =
  | Headers
  | Record<string, string | string[] | undefined>
  | Iterable<[string, string]>;

/** A verified webhook delivery. */
export interface WebhookEvent {
  /** message.queued, message.sent, message.delivered, message.read, message.failed, message.expired, message.unknown, message.received or wallet.topped_up. */
  type: string;
  /** The same on every retry of a delivery: dedupe on it. */
  deliveryId: string;
  occurredAt: string | null;
  /** The event's body as Ghala sent it, with its own snake_case names. */
  data: Record<string, unknown>;
  /** The message, or top-up, the event is about. */
  id: string | null;
  /** True when a test key sent the message. */
  test: boolean;
}

export interface VerifyWebhookOptions {
  /** The exact bytes you received. Never JSON.parse and re-stringify them: that changes the bytes and breaks the signature. */
  rawBody: string | Uint8Array;
  /** The request headers, in any casing. */
  headers: HeadersLike;
  /** The endpoint's signing secret, whsec_..., shown once in the dashboard. */
  secret: string;
  /** Seconds a timestamp may differ from now. Default 300. */
  toleranceSeconds?: number;
  /** Unix seconds. For tests. */
  now?: number;
}

/**
 * Checks that a delivery came from Ghala, and returns it parsed. Throws GhalaWebhookVerificationError otherwise.
 *
 *     app.post("/webhooks/ghala", express.raw({ type: "application/json" }), (req, res) => {
 *       const event = verifyWebhook({ rawBody: req.body, headers: req.headers, secret: process.env.GHALA_WEBHOOK_SECRET! });
 *       ...
 *       res.sendStatus(204);
 *     });
 */
export function verifyWebhook(options: VerifyWebhookOptions): WebhookEvent {
  const headers = lower(options.headers);
  const timestamp = headers["x-ghala-timestamp"] ?? "";
  const signature = headers["x-ghala-signature"] ?? "";
  const tolerance = options.toleranceSeconds ?? 300;
  const now = options.now ?? Math.floor(Date.now() / 1000);

  if (!options.secret) {
    throw new GhalaWebhookVerificationError("No webhook signing secret. It starts with whsec_ and is shown once in the dashboard.");
  }
  if (!/^\d+$/.test(timestamp)) {
    throw new GhalaWebhookVerificationError("The delivery has no valid X-Ghala-Timestamp header.");
  }
  if (Math.abs(now - Number(timestamp)) > tolerance) {
    throw new GhalaWebhookVerificationError("The delivery is too old, or the clock differs. It may be a replay.");
  }

  const body = typeof options.rawBody === "string" ? Buffer.from(options.rawBody, "utf8") : Buffer.from(options.rawBody);
  // The key is the whole secret, whsec_ included, over "{timestamp}.{raw body}".
  const expected = Buffer.from(
    "sha256=" + createHmac("sha256", options.secret).update(timestamp).update(".").update(body).digest("hex"),
  );
  const given = Buffer.from(signature);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    throw new GhalaWebhookVerificationError("The signature does not match. Check the secret and that you passed the raw body.");
  }

  let payload: unknown;
  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    throw new GhalaWebhookVerificationError("The delivery body is not JSON.");
  }
  if (!isRecord(payload)) throw new GhalaWebhookVerificationError("The delivery body is not an object.");

  const data = isRecord(payload.data) ? payload.data : {};
  return {
    type: headers["x-ghala-event"] ?? (typeof payload.event === "string" ? payload.event : ""),
    deliveryId: headers["x-ghala-delivery"] ?? "",
    occurredAt: typeof payload.occurred_at === "string" ? payload.occurred_at : null,
    data,
    id: data.id === undefined || data.id === null ? null : String(data.id),
    test: data.test === true,
  };
}

function lower(headers: HeadersLike): Record<string, string> {
  const out: Record<string, string> = {};
  const entries: Iterable<[string, string | string[] | undefined]> =
    typeof (headers as Headers).entries === "function" && !isRecord(headers)
      ? (headers as Headers).entries()
      : isIterable(headers)
        ? headers
        : Object.entries(headers as Record<string, string | string[] | undefined>);
  for (const [name, value] of entries) {
    if (value === undefined) continue;
    out[name.toLowerCase()] = Array.isArray(value) ? (value[0] ?? "") : value;
  }
  return out;
}

function isIterable(value: unknown): value is Iterable<[string, string]> {
  return typeof value === "object" && value !== null && Symbol.iterator in value;
}
