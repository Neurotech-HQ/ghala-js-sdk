import { describe, expect, it } from "vitest";
import { rig } from "./helpers.js";

describe("messages", () => {
  it("turns one number into a list and defaults type to text", async () => {
    const { ghala, http } = rig();
    http.reply(201, { job_id: "j1", status: "sent", messages: [] });
    await ghala.messages.send({ channel: "sms", from: "MYSHOP", to: "+255700000000", text: "Your order 1042 is ready." }, { idempotencyKey: "order-1042-ready" });

    const request = http.requests[0]!;
    expect(request.method).toBe("POST");
    expect(request.url).toBe("https://api.ghala.io/v1/messages");
    expect(request.headers["Content-Type"]).toBe("application/json");
    expect(http.json()).toEqual({ channel: "sms", from: "MYSHOP", to: ["+255700000000"], text: "Your order 1042 is ready.", type: "text" });
  });

  it("keeps a WhatsApp template as given and sets its type", async () => {
    const { ghala, http } = rig();
    http.reply(201, { job_id: "j1" });
    await ghala.messages.send({
      channel: "whatsapp",
      to: ["255712345678", "255754000111"],
      template: { name: "order_update", language: "en", params: ["Customer name", "1042"] },
    });

    const body = http.json();
    expect(body.type).toBe("template");
    expect(body.to).toEqual(["255712345678", "255754000111"]);
    expect(body.template).toEqual({ name: "order_update", language: "en", params: ["Customer name", "1042"] });
  });

  it("does not overwrite a type you set, and converts camelCase names at the top level only", async () => {
    const { ghala, http } = rig();
    http.reply(201, { job_id: "j1" });
    await ghala.messages.send({ channel: "instagram", to: "17841400123456789", type: "quick_replies", text: "Which size?", quickReplies: [{ title: "S", payload: "s" }] });

    const body = http.json();
    expect(body.type).toBe("quick_replies");
    expect(body.quick_replies).toEqual([{ title: "S", payload: "s" }]);
    expect(body.quickReplies).toBeUndefined();
  });

  it("builds the get and templates paths", async () => {
    const { ghala, http } = rig();
    http.reply(200, { id: "abc" }).reply(200, { data: [] });
    await ghala.messages.get("a b/c");
    await ghala.messages.templates({ limit: 10 });

    expect(http.requests[0]?.url).toBe("https://api.ghala.io/v1/messages/a%20b%2Fc");
    expect(http.requests[1]?.url).toBe("https://api.ghala.io/v1/messages/templates?limit=10");
  });
});
