import { inspect } from "node:util";
import { HttpClient } from "./http.js";
import type { ResolvedConfig } from "./http.js";
import { ContactsResource } from "./resources/contacts.js";
import { MessagesResource } from "./resources/messages.js";
import { OtpResource } from "./resources/otp.js";
import { WalletResource } from "./resources/wallet.js";
import type { GhalaOptions } from "./types.js";

export const DEFAULT_BASE_URL = "https://api.ghala.io";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_RETRIES = 2;

/**
 * The Ghala client. The key comes from the options, or from the GHALA_KEY environment variable:
 *
 *     const ghala = new Ghala();                       // reads GHALA_KEY
 *     await ghala.messages.send({ channel: "sms", from: "MYSHOP", to: "255712345678", text: "Your order is ready." },
 *       { idempotencyKey: "order-1042-ready" });
 */
export class Ghala {
  readonly messages: MessagesResource;
  readonly otp: OtpResource;
  readonly contacts: ContactsResource;
  readonly wallet: WalletResource;
  readonly baseUrl: string;

  // A private field, so the key never shows in console.log, util.inspect or JSON.stringify.
  readonly #apiKey: string;

  /** @param apiKeyOrOptions A key, or the options with `apiKey` in them. */
  constructor(apiKeyOrOptions?: string | GhalaOptions, maybeOptions: GhalaOptions = {}) {
    const options: GhalaOptions =
      typeof apiKeyOrOptions === "string" ? { ...maybeOptions, apiKey: apiKeyOrOptions } : (apiKeyOrOptions ?? {});

    const key = (options.apiKey ?? env("GHALA_KEY") ?? "").trim();
    if (key === "") {
      throw new Error("No Ghala key. Pass one, or set the GHALA_KEY environment variable.");
    }
    // Visible ASCII only: a space, a newline or a control character would let a key break out of its header.
    if (!/^[\x21-\x7e]+$/.test(key)) {
      throw new Error("The Ghala key has a space, a newline or another character it cannot hold. Check it.");
    }
    if (inBrowser() && !options.dangerouslyAllowBrowser) {
      throw new Error(
        "A Ghala key must stay on your server: in a browser everyone who opens the page can read it. Call Ghala from your backend.",
      );
    }
    this.#apiKey = key;
    this.baseUrl = (options.baseUrl ?? env("GHALA_API_URL") ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    assertSecureUrl(this.baseUrl);

    const fetchImpl = options.fetch ?? (globalThis.fetch as GhalaOptions["fetch"] | undefined);
    if (!fetchImpl) throw new Error("No fetch found. Use Node 18 or newer, or pass `fetch` in the options.");

    const config: ResolvedConfig = {
      apiKey: key,
      baseUrl: this.baseUrl,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      maxRetries: Math.max(0, options.maxRetries ?? DEFAULT_MAX_RETRIES),
      fetch: fetchImpl,
      sleep: options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms))),
    };
    const http = new HttpClient(config);
    this.messages = new MessagesResource(http);
    this.otp = new OtpResource(http);
    this.contacts = new ContactsResource(http);
    this.wallet = new WalletResource(http);
  }

  /** Builds a client from GHALA_KEY, and GHALA_API_URL when set. */
  static fromEnv(options: Omit<GhalaOptions, "apiKey"> = {}): Ghala {
    return new Ghala(options);
  }

  /** True for a ghala_test_ key, which sends through the sandbox and costs nothing. */
  isTestKey(): boolean {
    return this.#apiKey.startsWith("ghala_test_");
  }

  toJSON(): Record<string, unknown> {
    return { baseUrl: this.baseUrl, key: this.maskedKey() };
  }

  [inspect.custom](): string {
    return `Ghala { baseUrl: '${this.baseUrl}', key: '${this.maskedKey()}' }`;
  }

  private maskedKey(): string {
    return `${this.#apiKey.slice(0, 15)}...`;
  }
}

/** The key goes in a header on every call, so it only travels over https. Loopback is allowed for local testing. */
function assertSecureUrl(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error(`The Ghala base URL is not a valid URL: ${url}`);
  }
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) || parsed.hostname.endsWith(".localhost");
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && loopback)) {
    throw new Error("The Ghala base URL must be https, so the key is never sent in clear text. http is only allowed for localhost.");
  }
}

function inBrowser(): boolean {
  const scope = globalThis as { window?: unknown; document?: unknown };
  return scope.window !== undefined && scope.document !== undefined;
}

function env(name: string): string | undefined {
  if (typeof process === "undefined") return undefined;
  const value = process.env[name];
  return value === undefined || value === "" ? undefined : value;
}
