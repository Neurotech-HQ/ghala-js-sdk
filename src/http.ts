import { randomUUID } from "node:crypto";
import { GhalaError, isRecord } from "./errors.js";
import type { FetchLike, Meta, RateLimit } from "./types.js";
import { VERSION } from "./version.js";

export interface ResolvedConfig {
  apiKey: string;
  baseUrl: string;
  timeoutMs: number;
  maxRetries: number;
  fetch: FetchLike;
  sleep: (ms: number) => Promise<void>;
}

export interface CallOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  query?: Record<string, unknown>;
  body?: Record<string, unknown>;
  /** True for a send: the call carries an Idempotency-Key and is safe to repeat. */
  idempotent?: boolean;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export interface Reply {
  data: Record<string, unknown>;
  meta: Meta;
}

const KEY_PATTERN = /^[\x21-\x7e]{1,255}$/;

export class HttpClient {
  // A private field, so console.log(ghala.messages) and util.inspect never show the key it holds.
  readonly #config: ResolvedConfig;

  constructor(config: ResolvedConfig) {
    this.#config = config;
  }

  /**
   * One call to the API. A call is repeated, after a pause, only when Ghala says the failure is retryable, only
   * when repeating is safe (a read, or a write with its key), and always with the same Idempotency-Key, so a
   * retry can never send twice.
   */
  async call(options: CallOptions): Promise<Reply> {
    const key = options.idempotent ? resolveKey(options.idempotencyKey) : undefined;
    const url = this.#config.baseUrl + "/" + options.path.replace(/^\/+/, "") + queryString(options.query);

    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.#config.apiKey}`,
      Accept: "application/json",
    };
    if (typeof process !== "undefined") headers["User-Agent"] = `ghala-js/${VERSION}`;
    let payload: string | undefined;
    if (options.body !== undefined) {
      payload = JSON.stringify(options.body);
      headers["Content-Type"] = "application/json";
    }
    if (key !== undefined) headers["Idempotency-Key"] = key;

    const repeatable = options.method === "GET" || key !== undefined;

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.once(options, url, headers, payload, key);
      } catch (error) {
        if (!(error instanceof GhalaError)) throw error;
        // provider_unavailable may mean the message went out. The key replays that answer, so asking again
        // gains nothing: look the message up instead, as the docs say.
        if (
          !repeatable ||
          !error.retryable ||
          error.errorCode === "provider_unavailable" ||
          attempt >= this.#config.maxRetries ||
          options.signal?.aborted
        ) {
          throw error;
        }
        await this.#config.sleep(delayMs(attempt, error.retryAfter));
      }
    }
  }

  private async once(
    options: CallOptions,
    url: string,
    headers: Record<string, string>,
    payload: string | undefined,
    key: string | undefined,
  ): Promise<Reply> {
    const timer = new AbortController();
    const timeout = setTimeout(() => timer.abort(), this.#config.timeoutMs);
    const onAbort = () => timer.abort();
    options.signal?.addEventListener("abort", onAbort, { once: true });
    if (options.signal?.aborted) timer.abort();

    let response: Response;
    let text: string;
    try {
      response = await this.#config.fetch(url, {
        method: options.method,
        headers,
        body: payload,
        signal: timer.signal,
        redirect: "error",
      });
      // The timeout and an abort also cover reading the body: an answer that stalls or is cut off is a
      // retryable network error, not a raw TypeError and not a hang.
      text = await readCapped(response, MAX_BODY, key);
    } catch (cause) {
      if (cause instanceof GhalaError) throw cause;
      const callerAborted = options.signal?.aborted === true;
      const timedOut = timer.signal.aborted && !callerAborted;
      const redirected = !timedOut && !callerAborted && /redirect/i.test(describe(cause));
      throw new GhalaError({
        message: timedOut
          ? `Ghala did not answer within ${this.#config.timeoutMs} ms.`
          : redirected
            ? "Ghala answered with a redirect. Check the base URL: it should be https://api.ghala.io."
            : callerAborted
            ? "The request was aborted."
            : `Could not reach Ghala: ${cause instanceof Error ? cause.message : String(cause)}`,
        status: 0,
        errorCode: timedOut ? "timeout" : callerAborted ? "aborted" : redirected ? "unexpected_redirect" : "network_error",
        retryable: !callerAborted && !redirected,
        idempotencyKey: key,
        cause,
      });
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener("abort", onAbort);
    }

    const requestId = response.headers.get("x-request-id") ?? undefined;
    const rateLimit = readRateLimit(response.headers);

    let data: Record<string, unknown> = {};
    if (text !== "") {
      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        throw new GhalaError({
          message: `Ghala answered with something that is not JSON (HTTP ${response.status}).`,
          status: response.status,
          errorCode: "unknown",
          retryable: response.status >= 500,
          requestId,
          idempotencyKey: key,
          rateLimit,
        });
      }
      if (isRecord(parsed)) data = parsed;
      if (response.status >= 400) {
        throw GhalaError.fromResponse(response.status, parsed, {
          requestId,
          retryAfter: readRetryAfter(response.headers),
          idempotencyKey: key,
          rateLimit,
        });
      }
    } else if (response.status >= 400) {
      throw GhalaError.fromResponse(response.status, {}, {
        requestId,
        retryAfter: readRetryAfter(response.headers),
        idempotencyKey: key,
        rateLimit,
      });
    }

    return {
      data,
      meta: {
        status: response.status,
        requestId,
        idempotencyKey: key,
        replayed: response.headers.get("idempotency-replayed")?.toLowerCase() === "true",
        rateLimit,
      },
    };
  }
}

function describe(cause: unknown): string {
  if (!(cause instanceof Error)) return String(cause);
  const inner = (cause as { cause?: unknown }).cause;
  return `${cause.message} ${inner instanceof Error ? inner.message : ""}`;
}

function resolveKey(given: string | undefined): string {
  if (given === undefined) return `ghala-js-${randomUUID().replace(/-/g, "")}`;
  // 1 to 255 visible ASCII characters. An empty key would switch deduplication off.
  if (!KEY_PATTERN.test(given)) {
    throw new TypeError("An idempotency key is 1 to 255 visible ASCII characters, with no spaces.");
  }
  return given;
}

/** The most an answer may hold. Ghala answers are small; more is refused, not read into memory. */
const MAX_BODY = 10_000_000;

async function readCapped(response: Response, max: number, key: string | undefined): Promise<string> {
  const tooBig = () =>
    new GhalaError({
      message: "The answer is larger than the SDK accepts.",
      status: response.status,
      errorCode: "response_too_large",
      retryable: false,
      idempotencyKey: key,
    });
  if (Number(response.headers.get("content-length")) > max) throw tooBig();
  if (!response.body) return await response.text();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await reader.cancel().catch(() => undefined);
      throw tooBig();
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}

function queryString(query: Record<string, unknown> | undefined): string {
  if (!query) return "";
  const pairs: string[] = [];
  for (const [name, value] of Object.entries(query)) {
    if (value === undefined || value === null) continue;
    const text = typeof value === "boolean" ? (value ? "true" : "false") : String(value);
    pairs.push(`${encodeURIComponent(snake(name))}=${encodeURIComponent(text)}`);
  }
  return pairs.length === 0 ? "" : `?${pairs.join("&")}`;
}

function snake(name: string): string {
  return name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
}

function readRetryAfter(headers: Headers): number | undefined {
  const value = headers.get("retry-after");
  return value !== null && /^\d+$/.test(value) ? Number(value) : undefined;
}

function readRateLimit(headers: Headers): RateLimit | undefined {
  const limit = headers.get("x-ratelimit-limit");
  const remaining = headers.get("x-ratelimit-remaining");
  const reset = headers.get("x-ratelimit-reset");
  if (limit === null || remaining === null || reset === null) return undefined;
  if (![limit, remaining, reset].every((v) => /^\d+$/.test(v))) return undefined;
  return { limit: Number(limit), remaining: Number(remaining), resetsAt: Number(reset) };
}

function delayMs(attempt: number, retryAfter: number | undefined): number {
  if (retryAfter !== undefined) return Math.min(retryAfter, 60) * 1000;
  return Math.min(8000, 500 * 2 ** attempt) + Math.floor(Math.random() * 250);
}
