import { describe, expect, it } from "vitest";
import { GhalaError } from "../src/index.js";
import { errorBody, rig, SMS } from "./helpers.js";

describe("retries", () => {
  it("repeats a retryable send with the same key, after the pause Ghala asked for", async () => {
    const { ghala, http, slept } = rig();
    http.reply(429, errorBody("rate_limited", true), { "Retry-After": "3" }).reply(201, { job_id: "j1", status: "queued" });

    const result = await ghala.messages.send(SMS);

    expect(result.jobId).toBe("j1");
    expect(http.requests).toHaveLength(2);
    const first = http.requests[0]!.headers["Idempotency-Key"];
    expect(first).toMatch(/^ghala-js-[0-9a-f]{32}$/);
    expect(http.requests[1]!.headers["Idempotency-Key"]).toBe(first);
    expect(slept).toEqual([3000]);
  });

  it("uses a key you give as is", async () => {
    const { ghala, http } = rig();
    http.reply(201, { job_id: "j1" });
    await ghala.messages.send(SMS, { idempotencyKey: "order-1042-ready" });
    expect(http.requests[0]!.headers["Idempotency-Key"]).toBe("order-1042-ready");
  });

  it("does not repeat an error that is not retryable", async () => {
    const { ghala, http } = rig();
    http.reply(402, errorBody("insufficient_funds", false));
    await expect(ghala.messages.send(SMS)).rejects.toBeInstanceOf(GhalaError);
    expect(http.requests).toHaveLength(1);
  });

  it("never repeats provider_unavailable on a send", async () => {
    const { ghala, http } = rig();
    http.reply(503, errorBody("provider_unavailable", true, { type: "unavailable" }));
    await expect(ghala.messages.send(SMS)).rejects.toMatchObject({ errorCode: "provider_unavailable" });
    expect(http.requests).toHaveLength(1);
  });

  it("repeats a network failure on a send with the same key", async () => {
    const { ghala, http } = rig();
    http.fail(new TypeError("fetch failed")).reply(201, { job_id: "j2" });
    await ghala.messages.send(SMS);

    expect(http.requests).toHaveLength(2);
    expect(http.requests[1]!.headers["Idempotency-Key"]).toBe(http.requests[0]!.headers["Idempotency-Key"]);
  });

  it("never repeats a write that has no key", async () => {
    const { ghala, http } = rig();
    http.reply(429, errorBody("rate_limited", true));
    await expect(ghala.contacts.create({ phone: "255712345678" })).rejects.toBeInstanceOf(GhalaError);
    expect(http.requests).toHaveLength(1);
  });

  it("repeats a read", async () => {
    const { ghala, http } = rig();
    http.reply(500, errorBody("internal", true)).reply(200, { wallet: { balance_minor: 5 } });
    expect((await ghala.wallet.balance()).balanceMinor).toBe(5);
    expect(http.requests).toHaveLength(2);
  });

  it("gives up after the limit", async () => {
    const { ghala, http } = rig({ maxRetries: 2 });
    const limited = errorBody("rate_limited", true);
    http.reply(429, limited).reply(429, limited).reply(429, limited);
    await expect(ghala.messages.send(SMS)).rejects.toMatchObject({ errorCode: "rate_limited" });
    expect(http.requests).toHaveLength(3);
  });

  it("does not retry when set to zero", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.reply(429, errorBody("rate_limited", true));
    await expect(ghala.messages.send(SMS)).rejects.toBeInstanceOf(GhalaError);
    expect(http.requests).toHaveLength(1);
  });

  it("refuses a bad key before sending anything", async () => {
    const { ghala, http } = rig();
    for (const bad of ["", "x".repeat(256), "has space", "tab\there"]) {
      await expect(ghala.messages.send(SMS, { idempotencyKey: bad })).rejects.toThrow(TypeError);
    }
    expect(http.requests).toHaveLength(0);
  });

  it("stops retrying when the caller aborts", async () => {
    const { ghala, http } = rig();
    const controller = new AbortController();
    http.fail(new TypeError("fetch failed"));
    controller.abort();
    await expect(ghala.messages.send(SMS, { signal: controller.signal })).rejects.toMatchObject({ errorCode: "aborted", retryable: false });
    expect(http.requests).toHaveLength(1);
  });
});
