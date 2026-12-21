import { describe, expect, it } from "vitest";
import { rig } from "./helpers.js";

describe("pagination", () => {
  it("walks every page with for await, fetching as it goes", async () => {
    const { ghala, http } = rig();
    http
      .reply(200, { data: [{ id: "a" }, { id: "b" }], has_more: true, next_cursor: "c1" })
      .reply(200, { data: [{ id: "c" }], has_more: false });

    const ids: string[] = [];
    for await (const message of await ghala.messages.list({ status: "failed" })) ids.push(message.id);

    expect(ids).toEqual(["a", "b", "c"]);
    expect(http.requests).toHaveLength(2);
    expect(http.requests[0]?.url).toBe("https://api.ghala.io/v1/messages?status=failed");
    expect(http.requests[1]?.url).toBe("https://api.ghala.io/v1/messages?status=failed&cursor=c1");
  });

  it("has each() for the same walk", async () => {
    const { ghala, http } = rig();
    http.reply(200, { data: [{ id: "a" }], has_more: true, next_cursor: "c1" }).reply(200, { data: [{ id: "b" }], has_more: false });

    const ids: string[] = [];
    for await (const contact of ghala.contacts.each()) ids.push(contact.id);
    expect(ids).toEqual(["a", "b"]);
  });

  it("lets you step page by page", async () => {
    const { ghala, http } = rig();
    http.reply(200, { data: [{ id: "a" }], has_more: true, next_cursor: "c1" }).reply(200, { data: [{ id: "b" }], has_more: false });

    const first = await ghala.messages.list();
    expect(first.hasNextPage()).toBe(true);
    const second = await first.nextPage();
    expect(second?.items[0]?.id).toBe("b");
    expect(second?.hasNextPage()).toBe(false);
    expect(await second?.nextPage()).toBeNull();
  });

  it("knows a last page and carries meta", async () => {
    const { ghala, http } = rig();
    http.reply(200, { data: [{ id: "a" }], has_more: false }, { "X-RateLimit-Limit": "600", "X-RateLimit-Remaining": "10", "X-RateLimit-Reset": "1766318400" });

    const page = await ghala.contacts.list();
    expect(page.items).toHaveLength(1);
    expect(page.hasNextPage()).toBe(false);
    expect(page.meta.rateLimit?.remaining).toBe(10);
  });
});
