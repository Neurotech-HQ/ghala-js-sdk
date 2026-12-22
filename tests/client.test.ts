import { inspect } from "node:util";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Ghala, VERSION } from "../src/index.js";
import { rig } from "./helpers.js";
import pkg from "../package.json" with { type: "json" };

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("Ghala client", () => {
  it("refuses to start without a key", () => {
    vi.stubEnv("GHALA_KEY", "");
    expect(() => new Ghala()).toThrow(/No Ghala key/);
  });

  it("reads the key from the environment", async () => {
    vi.stubEnv("GHALA_KEY", "ghala_test_envkey_secret");
    const { http } = rig({ apiKey: undefined });
    http.reply(200, { wallet: {} });
    const ghala = Ghala.fromEnv({ fetch: http.fetch });
    await ghala.wallet.balance();

    expect(http.requests[0]?.headers.Authorization).toBe("Bearer ghala_test_envkey_secret");
    expect(ghala.isTestKey()).toBe(true);
  });

  it("takes a key as the first argument", () => {
    const ghala = new Ghala("ghala_live_a_b", { fetch: rig().http.fetch });
    expect(ghala.isTestKey()).toBe(false);
  });

  it("has a default base URL and two overrides", () => {
    vi.stubEnv("GHALA_API_URL", "");
    expect(new Ghala({ apiKey: "ghala_live_a_b" }).baseUrl).toBe("https://api.ghala.io");

    vi.stubEnv("GHALA_API_URL", "https://example.test/");
    expect(new Ghala({ apiKey: "ghala_live_a_b" }).baseUrl).toBe("https://example.test");
    expect(new Ghala({ apiKey: "ghala_live_a_b", baseUrl: "https://other.test" }).baseUrl).toBe("https://other.test");
  });

  it("keeps the key out of logs and JSON", () => {
    const { ghala } = rig();
    const printed = inspect(ghala) + JSON.stringify(ghala) + JSON.stringify({ ghala });
    expect(printed).not.toContain("secretsecretsecret");
    expect(printed).toContain("ghala_test_abc1");
  });

  it("sends the standard headers and no idempotency key on a read", async () => {
    const { ghala, http } = rig();
    http.reply(200, { wallet: {} });
    await ghala.wallet.balance();

    const request = http.requests[0]!;
    expect(request.method).toBe("GET");
    expect(request.url).toBe("https://api.ghala.io/v1/wallet");
    expect(request.headers.Accept).toBe("application/json");
    expect(request.headers["User-Agent"]).toBe(`ghala-js/${VERSION}`);
    expect(request.headers["Idempotency-Key"]).toBeUndefined();
  });

  it("encodes the query, drops nulls and snake_cases the names", async () => {
    const { ghala, http } = rig();
    http.reply(200, { data: [], has_more: false });
    await ghala.messages.list({ phone: "+255 712", test: true, status: undefined, campaignId: "c1", limit: 5 });

    expect(http.requests[0]?.url).toBe("https://api.ghala.io/v1/messages?phone=%2B255%20712&test=true&campaign_id=c1&limit=5");
  });

  it("treats an answer that is not JSON as an error", async () => {
    const { ghala, http } = rig({ maxRetries: 0 });
    http.replyRaw(200, "<html>bad gateway</html>");
    await expect(ghala.wallet.balance()).rejects.toMatchObject({ errorCode: "unknown", status: 200 });
  });

  it("keeps the package version and the exported VERSION together", () => {
    expect(VERSION).toBe(pkg.version);
  });

  it("refuses to run in a browser unless told to", () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("document", {});
    expect(() => new Ghala({ apiKey: "ghala_test_a_b" })).toThrow(/stay on your server/);
    expect(() => new Ghala({ apiKey: "ghala_test_a_b", dangerouslyAllowBrowser: true })).not.toThrow();
  });
});

describe("base URL safety", () => {
  it("refuses a URL that would send the key in clear text", () => {
    expect(() => new Ghala({ apiKey: "ghala_test_a_b", baseUrl: "http://api.ghala.io" })).toThrow(/must be https/);
    expect(() => new Ghala({ apiKey: "ghala_test_a_b", baseUrl: "ftp://x.test" })).toThrow(/must be https/);
    expect(() => new Ghala({ apiKey: "ghala_test_a_b", baseUrl: "not a url" })).toThrow(/not a valid URL/);
  });

  it("allows https and loopback http", () => {
    for (const baseUrl of ["https://api.ghala.io", "http://localhost:8080", "http://127.0.0.1:9", "http://[::1]:9"]) {
      expect(() => new Ghala({ apiKey: "ghala_test_a_b", baseUrl })).not.toThrow();
    }
  });

  it("also checks GHALA_API_URL", () => {
    vi.stubEnv("GHALA_API_URL", "http://api.ghala.io");
    expect(() => new Ghala({ apiKey: "ghala_test_a_b" })).toThrow(/must be https/);
  });
});
