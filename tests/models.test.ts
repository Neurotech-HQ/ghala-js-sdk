import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { rig, SMS } from "./helpers.js";

describe("answers", () => {
  it("types a send result", async () => {
    const { ghala, http } = rig();
    http.reply(201, {
      job_id: "job_1",
      status: "queued",
      messages: [{ id: "m1", phone: "255712345678", channel: "sms", status: "queued", parts: 1, price_minor: 20000, test: true }],
      invalid: ["abc"],
      suppressed: [],
      duplicates: [],
      parts: 1,
      charged_minor: 20000,
      something_new: "kept",
    });

    const result = await ghala.messages.send(SMS);

    expect(result.jobId).toBe("job_1");
    expect(result.chargedMinor).toBe(20000);
    expect(result.invalid).toEqual(["abc"]);
    expect(result.messages[0]?.test).toBe(true);
    expect(result.messages[0]?.priceMinor).toBe(20000);
    // The API's own body is kept, so a field the SDK has no property for yet is not lost.
    expect(result.raw.something_new).toBe("kept");
    expect(result.raw.job_id).toBe("job_1");
  });

  it("hides meta and raw from JSON and console.log", async () => {
    const { ghala, http } = rig();
    http.reply(200, { id: "c1", phone: "255712345678" });
    const contact = await ghala.contacts.get("c1");

    expect(Object.keys(contact)).not.toContain("meta");
    expect(JSON.stringify(contact)).not.toContain("meta");
    expect(inspect(contact)).not.toContain("raw");
    expect(contact.meta.status).toBe(200);
  });

  it("is frozen", async () => {
    const { ghala, http } = rig();
    http.reply(200, { id: "c1" });
    const contact = await ghala.contacts.get("c1");
    expect(() => {
      (contact as { name: string | null }).name = "x";
    }).toThrow(TypeError);
  });

  it("fills in what the API left out", async () => {
    const { ghala, http } = rig();
    http.reply(201, {});
    const result = await ghala.messages.send(SMS);
    expect(result.jobId).toBe("");
    expect(result.messages).toEqual([]);
    expect(result.chargedMinor).toBe(0);
  });

  it("carries status, request id, replay flag and rate limit in meta", async () => {
    const { ghala, http } = rig();
    http.reply(201, { job_id: "j1" }, {
      "X-Request-Id": "req_9",
      "Idempotency-Replayed": "true",
      "X-RateLimit-Limit": "600",
      "X-RateLimit-Remaining": "598",
      "X-RateLimit-Reset": "1766318400",
    });

    const { meta } = await ghala.messages.send(SMS, { idempotencyKey: "k-9" });

    expect(meta).toEqual({
      status: 201,
      requestId: "req_9",
      idempotencyKey: "k-9",
      replayed: true,
      rateLimit: { limit: 600, remaining: 598, resetsAt: 1766318400 },
    });
  });

  it("says nothing about replay or rate limit when Ghala did not", async () => {
    const { ghala, http } = rig();
    http.reply(200, { wallet: {} });
    const { meta } = await ghala.wallet.balance();
    expect(meta.replayed).toBe(false);
    expect(meta.rateLimit).toBeUndefined();
    expect(meta.idempotencyKey).toBeUndefined();
  });
});
