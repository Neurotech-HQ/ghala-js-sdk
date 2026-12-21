import { describe, expect, it } from "vitest";
import { GhalaWebhookVerificationError, verifyWebhook } from "../src/index.js";

const SECRET = "whsec_test_secret";
const TIMESTAMP = "1764352602";
const BODY =
  '{"event":"message.delivered","occurred_at":"2026-11-28T17:54:53.338Z","data":{"id":"beed6233-06e0-4805-aba8-c506fe88ab88","status":"delivered","channel":"sms","to":"255712345678","test":true}}';
// Computed apart from this SDK, with Python's hmac, over "{timestamp}.{body}". The PHP SDK uses the same one.
const SIGNATURE = "sha256=c75bf14e965381f946d555b3b2c29686f6dbb8b3929cab5b20f9c0f10097216d";

const headers = (): Record<string, string> => ({
  "X-Ghala-Event": "message.delivered",
  "X-Ghala-Delivery": "4b65e28e-7b5b-41ab-bd1c-618fbb7adc58",
  "X-Ghala-Timestamp": TIMESTAMP,
  "X-Ghala-Signature": SIGNATURE,
});

const verify = (over: Partial<Parameters<typeof verifyWebhook>[0]> = {}) =>
  verifyWebhook({ rawBody: BODY, headers: headers(), secret: SECRET, now: 1764352700, ...over });

describe("verifyWebhook", () => {
  it("parses a valid delivery", () => {
    const event = verify();

    expect(event.type).toBe("message.delivered");
    expect(event.deliveryId).toBe("4b65e28e-7b5b-41ab-bd1c-618fbb7adc58");
    expect(event.id).toBe("beed6233-06e0-4805-aba8-c506fe88ab88");
    expect(event.test).toBe(true);
    expect(event.occurredAt).toBe("2026-11-28T17:54:53.338Z");
    expect(event.data.status).toBe("delivered");
  });

  it("takes the body as bytes, and headers as a Headers object or in any casing", () => {
    expect(verify({ rawBody: new TextEncoder().encode(BODY) }).type).toBe("message.delivered");
    expect(verify({ headers: new Headers(headers()) }).type).toBe("message.delivered");
    const lower = Object.fromEntries(Object.entries(headers()).map(([k, v]) => [k.toLowerCase(), v]));
    expect(verify({ headers: lower }).type).toBe("message.delivered");
    expect(verify({ headers: { ...lower, "x-ghala-event": ["message.delivered"] } }).type).toBe("message.delivered");
  });

  it("refuses a changed or re-encoded body", () => {
    expect(() => verify({ rawBody: BODY.replace("delivered", "failed") })).toThrow(GhalaWebhookVerificationError);
    expect(() => verify({ rawBody: JSON.stringify(JSON.parse(BODY), null, 2) })).toThrow(/signature/);
  });

  it("refuses a wrong or missing secret", () => {
    expect(() => verify({ secret: "whsec_other" })).toThrow(GhalaWebhookVerificationError);
    expect(() => verify({ secret: "" })).toThrow(/signing secret/);
  });

  it("refuses an old timestamp, and accepts the edge", () => {
    expect(() => verify({ now: 1764352602 + 301 })).toThrow(/too old/);
    expect(verify({ now: 1764352602 + 300 }).type).toBe("message.delivered");
    expect(() => verify({ now: 1764352602 - 301 })).toThrow(/too old/);
  });

  it("refuses missing or bad headers", () => {
    const { "X-Ghala-Signature": _drop, ...noSignature } = headers();
    expect(() => verify({ headers: noSignature })).toThrow(GhalaWebhookVerificationError);
    expect(() => verify({ headers: { ...headers(), "X-Ghala-Timestamp": "soon" } })).toThrow(/Timestamp/);
    expect(() => verify({ headers: {} })).toThrow(GhalaWebhookVerificationError);
  });

  it("refuses a signature of another length without throwing a different error", () => {
    expect(() => verify({ headers: { ...headers(), "X-Ghala-Signature": "sha256=abc" } })).toThrow(GhalaWebhookVerificationError);
  });
});
