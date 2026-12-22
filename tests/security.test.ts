import { inspect } from "node:util";
import { describe, expect, it } from "vitest";
import { Ghala, GhalaError } from "../src/index.js";
import { errorBody, FakeFetch, rig, SMS } from "./helpers.js";

const KEY = "ghala_test_sekret_k3y_value";

function client(http: FakeFetch): Ghala {
  return new Ghala({ apiKey: KEY, fetch: http.fetch, sleep: async () => undefined });
}

describe("security", () => {
  it("no dump of the client or a resource shows the key", () => {
    const http = new FakeFetch();
    const ghala = client(http);
    const seen = [
      inspect(ghala, { depth: 6 }),
      inspect(ghala.messages, { depth: 6 }),
      JSON.stringify(ghala),
      String(ghala),
      JSON.stringify(Object.getOwnPropertyNames(ghala)),
    ].join("\n");
    expect(seen).not.toContain("sekret_k3y_value");
  });

  it("sends the key in the Authorization header", async () => {
    const http = new FakeFetch().reply(200, { wallet: { currency: "TZS" } });
    await client(http).wallet.balance();
    expect(http.requests[0]?.headers.Authorization).toBe(`Bearer ${KEY}`);
  });

  it("an error never carries the key or the request content", async () => {
    const http = new FakeFetch().reply(422, errorBody("invalid_code", false));
    const error = await client(http)
      .otp.verify({ to: "255700000001", code: "918273" })
      .catch((e: unknown) => e);
    const seen = `${String((error as Error).message)} ${inspect(error, { depth: 8 })} ${String((error as Error).stack)}`;
    expect(seen).not.toContain("sekret_k3y_value");
    expect(seen).not.toContain("918273");
  });

  it("a send error does not echo the message text", async () => {
    const http = new FakeFetch().reply(400, errorBody("unknown_field", false));
    const error = await client(http)
      .messages.send({ ...SMS, text: "private words 55123" }, { idempotencyKey: "k-9" })
      .catch((e: unknown) => e);
    expect(inspect(error, { depth: 8 })).not.toContain("private words");
  });

  it("refuses a key that could break a header", () => {
    for (const apiKey of ["ghala_test_a b", "ghala_test_a\nX-Evil: 1", "ghala_test_a\rb", "ghala_test_a\tb", "ghala_test_é"]) {
      expect(() => new Ghala({ apiKey, fetch: new FakeFetch().fetch })).toThrow(/cannot hold/);
    }
  });

  it("trims a trailing newline from an env file", async () => {
    const http = new FakeFetch().reply(200, { wallet: { currency: "TZS" } });
    await new Ghala({ apiKey: "ghala_test_abc\n", fetch: http.fetch }).wallet.balance();
    expect(http.requests[0]?.headers.Authorization).toBe("Bearer ghala_test_abc");
  });

  it("an id with path characters cannot change the path", async () => {
    const { ghala, http } = rig();
    http.reply(200, { id: "x" }).reply(200, { id: "x" }).reply(204);
    await ghala.messages.get("../wallet");
    await ghala.contacts.get("x?y=z");
    await ghala.contacts.delete("a/b#c");
    expect(http.requests[0]?.url.endsWith("/v1/messages/..%2Fwallet")).toBe(true);
    expect(http.requests[1]?.url.endsWith("/v1/contacts/x%3Fy%3Dz")).toBe(true);
    expect(http.requests[2]?.url.endsWith("/v1/contacts/a%2Fb%23c")).toBe(true);
  });

  it("refuses an idempotency key that could break a header", async () => {
    const { ghala } = rig();
    await expect(ghala.messages.send(SMS, { idempotencyKey: "k1\r\nX-Evil: 1" })).rejects.toThrow();
  });

  it("refuses an answer larger than the limit, by its declared size", async () => {
    const { ghala, http } = rig();
    http.reply(200, { ok: true }, { "Content-Length": "20000000" });
    const error = await ghala.wallet.balance().catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GhalaError);
    expect(error).toMatchObject({ errorCode: "response_too_large", retryable: false });
  });

  it("refuses an answer larger than the limit, by what it streams", async () => {
    const { ghala, http } = rig();
    const chunk = new Uint8Array(1_000_000).fill(97);
    let sent = 0;
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        if (sent++ >= 12) controller.close();
        else controller.enqueue(chunk);
      },
    });
    (http as unknown as { queue: Response[] }).queue.push(new Response(body, { status: 200 }));
    const error = await ghala.wallet.balance().catch((e: unknown) => e);
    expect(error).toMatchObject({ errorCode: "response_too_large" });
  });

  it("a body that is not an object is an error, not a crash", async () => {
    for (const text of ['"just a string"', "12", "null", "\u0000\uffff not json"]) {
      const { ghala, http } = rig();
      http.replyRaw(200, text);
      const outcome = await ghala.wallet.balance().then(
        () => "ok",
        (e: unknown) => e,
      );
      if (outcome !== "ok") expect(outcome).toBeInstanceOf(GhalaError);
    }
  });
});
