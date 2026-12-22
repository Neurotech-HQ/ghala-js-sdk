import { randomBytes, randomInt } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { TestContext } from "vitest";
import { Ghala, GhalaError } from "../src/index.js";

// The real API, with a test key: nothing is charged to you and nothing is sent to a customer.
//
// Needs GHALA_TEST_KEY (a ghala_test_ key). Tests that send also need GHALA_TEST_PHONE: with the real sandbox on,
// SMS and WhatsApp really go out, so use a number you own. GHALA_TEST_FROM picks the sender (default GhalaTest).
// GHALA_API_URL points the run at another host. Without the key every test here is skipped.

const KEY = process.env.GHALA_TEST_KEY ?? "";
const PHONE = process.env.GHALA_TEST_PHONE ?? "";
const FROM = process.env.GHALA_TEST_FROM || "GhalaTest";
const SANDBOX_SKIPS = ["sandbox_cap_reached", "sandbox_recipient_cap_reached", "sandbox_paused", "otp_not_on"];

function client(t: TestContext): Ghala {
  if (KEY === "") t.skip("Set GHALA_TEST_KEY to a ghala_test_ key to run this.");
  if (!KEY.startsWith("ghala_test_")) t.skip("GHALA_TEST_KEY must be a test key. A live key is never used here.");
  return new Ghala({ apiKey: KEY });
}

function phone(t: TestContext): string {
  if (PHONE === "") t.skip("Set GHALA_TEST_PHONE to a number you own to run the tests that send.");
  return PHONE;
}

const sms = (to: string, text = "Ghala SDK sandbox check") => ({ channel: "sms", from: FROM, to, text });

/** A sandbox cap or a paused sandbox is not a bug in the SDK: skip. Anything else, a missing scope included, fails. */
async function guard<T>(t: TestContext, call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    if (error instanceof GhalaError) {
      if (SANDBOX_SKIPS.includes(error.errorCode)) t.skip(`The sandbox said ${error.errorCode}: ${error.message}`);
    }
    throw error;
  }
}

// The real API takes seconds, not milliseconds, to answer a send.
describe("sandbox", { timeout: 30_000 }, () => {
  it("answers a send, and a replay on the same key sends nothing new", async (t) => {
    const ghala = client(t);
    const to = phone(t);
    const key = `sdk_sandbox-${randomBytes(8).toString("hex")}`;

    const first = await guard(t, () => ghala.messages.send(sms(to), { idempotencyKey: key }));
    const again = await ghala.messages.send(sms(to), { idempotencyKey: key });

    expect(first.jobId).not.toBe("");
    expect(first.meta.replayed).toBe(false);
    expect(first.meta.idempotencyKey).toBe(key);
    expect(first.meta.requestId).toBeTruthy();
    expect(first.messages.length).toBeGreaterThan(0);
    expect(first.messages[0]?.test).toBe(true);
    expect(again.jobId).toBe(first.jobId);
    expect(again.meta.replayed).toBe(true);
  });

  it("refuses the same key with a different body", async (t) => {
    const ghala = client(t);
    const to = phone(t);
    const key = `sdk_sandbox-${randomBytes(8).toString("hex")}`;
    await guard(t, () => ghala.messages.send(sms(to, "first"), { idempotencyKey: key }));

    const error = await ghala.messages.send(sms(to, "second"), { idempotencyKey: key }).catch((e: unknown) => e);

    expect(error).toMatchObject({ errorCode: "idempotency_key_reused", status: 409, retryable: false });
  });

  it("refuses an unknown field and names it", async (t) => {
    const ghala = client(t);
    const error = await ghala.messages.send({ ...sms("255700000000"), not_a_field: 1 }).catch((e: unknown) => e);

    expect(error).toMatchObject({ status: 400, errorCode: "unknown_field", retryable: false });
    expect((error as GhalaError).requestId).toBeTruthy();
  });

  it("reads a sent message back, and lists", async (t) => {
    const ghala = client(t);
    const sent = await guard(t, () => ghala.messages.send(sms(phone(t))));
    const id = sent.messages[0]!.id;

    const message = await ghala.messages.get(id);
    expect(message.id).toBe(id);
    expect(message.test).toBe(true);

    const page = await ghala.messages.list({ limit: 5 });
    expect(page.items.length).toBeGreaterThanOrEqual(1);
    expect(page.meta.rateLimit?.limit).toBeGreaterThan(0);
  });

  it("says invalid_code for a wrong one-time code", async (t) => {
    const ghala = client(t);
    const sent = await guard(t, () => ghala.otp.send({ identifier: phone(t), channels: ["sms"], purpose: "sdk_sandbox" }));
    expect(sent.otpId).not.toBe("");

    const error = await ghala.otp.verify({ otpId: sent.otpId, code: "000000" }).catch((e: unknown) => e);

    expect(error).toMatchObject({ errorCode: "invalid_code", status: 422 });
  });

  it("creates, merges, updates, reads and deletes a contact", async (t) => {
    const ghala = client(t);
    // A made-up number, so no real person's contact is touched. Nothing is ever sent to it.
    const number = `255700${String(randomInt(0, 1_000_000)).padStart(6, "0")}`;

    const created = await guard(t, () => ghala.contacts.create({ phone: number, name: "SDK sandbox" }));
    try {
      expect(created.wasCreated).toBe(true);
      expect(created.id).not.toBe("");

      const merged = await ghala.contacts.create({ phone: number, name: "SDK sandbox merged" });
      expect(merged.wasCreated).toBe(false);
      expect(merged.id).toBe(created.id);

      const updated = await ghala.contacts.update(created.id, { phone: number, name: "SDK sandbox renamed" });
      expect(updated.name).toBe("SDK sandbox renamed");
      expect((await ghala.contacts.get(created.id)).name).toBe("SDK sandbox renamed");
    } finally {
      await ghala.contacts.delete(created.id);
    }

    const error = await ghala.contacts.get(created.id).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 404 });
  });

  it("answers the wallet", async (t) => {
    const ghala = client(t);
    const balance = await guard(t, () => ghala.wallet.balance());

    expect(balance.currency).not.toBe("");
    expect(balance.availableMinor).toBeGreaterThanOrEqual(0);

    const ledger = await ghala.wallet.ledger({ limit: 3 });
    expect(ledger.items.length).toBeLessThanOrEqual(3);
  });
});
