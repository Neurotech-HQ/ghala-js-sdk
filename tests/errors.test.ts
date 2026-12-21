import { describe, expect, it } from "vitest";
import { GhalaAuthenticationError, GhalaError, GhalaRateLimitError } from "../src/index.js";
import { errorBody, rig, SMS } from "./helpers.js";

describe("errors", () => {
  it("turns the envelope into a typed error", async () => {
    const { ghala, http } = rig();
    http.reply(402, errorBody("insufficient_funds", false), { "Retry-After": "12" });

    const error = await ghala.messages.send(SMS, { idempotencyKey: "k-1" }).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(GhalaError);
    expect(error).toMatchObject({
      errorCode: "insufficient_funds",
      status: 402,
      retryable: false,
      requestId: "req_123",
      retryAfter: 12,
      idempotencyKey: "k-1",
      message: "reason text",
    });
  });

  it("keeps the field", async () => {
    const { ghala, http } = rig();
    http.reply(400, errorBody("unknown_field", false, { field: "too" }));
    await expect(ghala.contacts.create({ phone: "1" })).rejects.toMatchObject({ field: "too", errorCode: "unknown_field" });
  });

  it("gives an auth error for 401 and 403 and a rate limit error for 429", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.reply(401, errorBody("unauthorized", false)).reply(403, errorBody("forbidden", false)).reply(429, errorBody("rate_limited", true));

    await expect(ghala.wallet.balance()).rejects.toBeInstanceOf(GhalaAuthenticationError);
    await expect(ghala.wallet.balance()).rejects.toBeInstanceOf(GhalaAuthenticationError);
    await expect(ghala.wallet.balance()).rejects.toBeInstanceOf(GhalaRateLimitError);
  });

  it("still has a code when the body has no envelope", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.reply(500, { message: "boom" });
    await expect(ghala.wallet.balance()).rejects.toMatchObject({ errorCode: "unknown", status: 500, retryable: false });
  });

  it("carries the rate limit on a failure", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.reply(429, errorBody("rate_limited", true), {
      "Retry-After": "5",
      "X-RateLimit-Limit": "600",
      "X-RateLimit-Remaining": "0",
      "X-RateLimit-Reset": "1766318400",
    });

    const error = (await ghala.contacts.get("c1").catch((e: unknown) => e)) as GhalaError;
    expect(error.rateLimit).toEqual({ limit: 600, remaining: 0, resetsAt: 1766318400 });
    expect(error.retryAfter).toBe(5);
  });

  it("reports a network failure as retryable with status 0", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.fail(new TypeError("fetch failed"));
    await expect(ghala.wallet.balance()).rejects.toMatchObject({ errorCode: "network_error", status: 0, retryable: true });
  });

  it("reports a timeout", async () => {
    const hang = (_url: string, init: Record<string, unknown> = {}): Promise<Response> =>
      new Promise((_resolve, reject) => {
        (init.signal as AbortSignal).addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
      });
    const slow = rig({ maxRetries: 0, timeoutMs: 10, fetch: hang });
    await expect(slow.ghala.wallet.balance()).rejects.toMatchObject({ errorCode: "timeout", retryable: true });
  });
});
