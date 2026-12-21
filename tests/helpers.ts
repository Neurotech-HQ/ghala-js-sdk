import { Ghala } from "../src/index.js";
import type { GhalaOptions } from "../src/index.js";

export interface Recorded {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: string | undefined;
}

type Queued = Response | Error;

/** A fetch that answers from a queue and records every request. No network. */
export class FakeFetch {
  requests: Recorded[] = [];
  private queue: Queued[] = [];

  reply(status: number, body: unknown = undefined, headers: Record<string, string> = {}): this {
    const text = body === undefined ? "" : JSON.stringify(body);
    this.queue.push(new Response(status === 204 ? null : text, { status, headers }));
    return this;
  }

  replyRaw(status: number, text: string): this {
    this.queue.push(new Response(text, { status }));
    return this;
  }

  fail(error: Error): this {
    this.queue.push(error);
    return this;
  }

  fetch = async (url: string, init: Record<string, unknown> = {}): Promise<Response> => {
    this.requests.push({
      method: String(init.method),
      url,
      headers: { ...(init.headers as Record<string, string>) },
      body: init.body as string | undefined,
    });
    const next = this.queue.shift();
    if (next === undefined) throw new Error(`FakeFetch has no answer queued for ${String(init.method)} ${url}`);
    if (next instanceof Error) throw next;
    return next;
  };

  json(index = 0): Record<string, unknown> {
    return JSON.parse(this.requests[index]?.body ?? "null") as Record<string, unknown>;
  }
}

export interface Rig {
  http: FakeFetch;
  ghala: Ghala;
  slept: number[];
}

export function rig(options: GhalaOptions = {}): Rig {
  const http = new FakeFetch();
  const slept: number[] = [];
  const ghala = new Ghala({
    apiKey: "ghala_test_abc123_secretsecretsecret",
    fetch: http.fetch,
    sleep: async (ms) => {
      slept.push(ms);
    },
    ...options,
  });
  return { http, ghala, slept };
}

export function errorBody(code: string, retryable: boolean, extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    code,
    message: "reason text",
    error: { type: "invalid", code, reason: "reason text", retryable, request_id: "req_123", ...extra },
  };
}

export const SMS = { channel: "sms", from: "ACME", to: "255712345678", text: "Hi" };
