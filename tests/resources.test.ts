import { describe, expect, it } from "vitest";
import { errorBody, rig } from "./helpers.js";

describe("otp", () => {
  it("sends with a key, verifies without, and converts camelCase", async () => {
    const { ghala, http } = rig();
    http
      .reply(201, { otp_id: "o1", expires_at: "2026-12-21T12:00:00Z", channels: [{ channel: "sms", status: "sent" }] })
      .reply(200, { otp_id: "o1", verified: true, purpose: "login", identifier: "255712345678", channel: "sms", verified_at: "2026-12-21T11:59:00Z" })
      .reply(201, { otp_id: "o1" });

    const sent = await ghala.otp.send({ identifier: "255712345678", channels: ["sms"], purpose: "login", ttlSeconds: 300 });
    const checked = await ghala.otp.verify({ otpId: sent.otpId, code: "482913" });
    await ghala.otp.resend({ otpId: "o1" });

    expect(sent.otpId).toBe("o1");
    expect(sent.channels[0]?.channel).toBe("sms");
    expect(checked.verified).toBe(true);
    expect(http.requests[0]?.url).toBe("https://api.ghala.io/v1/otp");
    expect(http.requests[0]?.headers["Idempotency-Key"]).toBeDefined();
    expect(http.json(0).ttl_seconds).toBe(300);
    expect(http.requests[1]?.url).toBe("https://api.ghala.io/v1/otp/verify");
    expect(http.requests[1]?.headers["Idempotency-Key"]).toBeUndefined();
    expect(http.json(1)).toEqual({ otp_id: "o1", code: "482913" });
    expect(http.requests[2]?.url).toBe("https://api.ghala.io/v1/otp/resend");
  });

  it("makes a wrong code an invalid_code error with the tries left", async () => {
    const { ghala, http } = rig();
    http.reply(422, errorBody("invalid_code", false, { attempts_left: 4 }));

    const error = await ghala.otp.verify({ otpId: "o1", code: "000000" }).catch((e: unknown) => e);
    expect(error).toMatchObject({ errorCode: "invalid_code", status: 422 });
    expect((error as { raw: { error: { attempts_left: number } } }).raw.error.attempts_left).toBe(4);
  });
});

describe("contacts", () => {
  it("tells a created contact from a merged one", async () => {
    const { ghala, http } = rig();
    http.reply(201, { id: "c1", phone: "255712345678", attributes: { city: "Dar" } }).reply(200, { id: "c1" });

    const created = await ghala.contacts.create({ phone: "255712345678", attributes: { firstName: "Amani" } });
    const merged = await ghala.contacts.create({ phone: "255712345678" });

    expect(created.wasCreated).toBe(true);
    expect(merged.wasCreated).toBe(false);
    expect(created.attributes).toEqual({ city: "Dar" });
    // Nested names are sent exactly as given.
    expect(http.json(0).attributes).toEqual({ firstName: "Amani" });
  });

  it("calls the right method and path for each operation", async () => {
    const { ghala, http } = rig();
    http.reply(200, { id: "c1" }).reply(200, { id: "c1" }).reply(204).reply(200, { created: 1 });

    await ghala.contacts.get("c1");
    await ghala.contacts.update("c1", { phone: "255712345678", name: "New name", groupIds: ["g1"], optInSource: "web" });
    await ghala.contacts.delete("c1");
    await ghala.contacts.import({ contacts: [{ phone: "255712345678" }], groupId: "g1" });

    expect(http.requests.map((r) => `${r.method} ${r.url}`)).toEqual([
      "GET https://api.ghala.io/v1/contacts/c1",
      "PUT https://api.ghala.io/v1/contacts/c1",
      "DELETE https://api.ghala.io/v1/contacts/c1",
      "POST https://api.ghala.io/v1/contacts/import",
    ]);
    expect(http.json(1)).toMatchObject({ group_ids: ["g1"], opt_in_source: "web" });
    expect(http.json(3).group_id).toBe("g1");
  });
});

describe("wallet", () => {
  it("reads the nested wallet", async () => {
    const { ghala, http } = rig();
    http.reply(200, { wallet: { currency: "TZS", balance_minor: 5000000, reserved_minor: 212000, available_minor: 4788000 }, rate_minor_per_part: 20000 });

    const balance = await ghala.wallet.balance();

    expect(balance).toMatchObject({ currency: "TZS", balanceMinor: 5000000, reservedMinor: 212000, availableMinor: 4788000, rateMinorPerPart: 20000 });
  });

  it("types ledger entries", async () => {
    const { ghala, http } = rig();
    http.reply(200, { data: [{ id: "l1", kind: "charge", amount_minor: -20000, balance_after_minor: 100, reference_type: "message", reference_id: "m1" }], has_more: false });

    const page = await ghala.wallet.ledger({ limit: 3 });

    expect(page.items[0]).toMatchObject({ kind: "charge", amountMinor: -20000, referenceId: "m1" });
    expect(http.requests[0]?.url).toBe("https://api.ghala.io/v1/wallet/ledger?limit=3");
  });
});
