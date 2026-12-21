import type { RateLimit } from "./types.js";

export interface GhalaErrorOptions {
  message: string;
  status: number;
  errorCode?: string;
  retryable?: boolean;
  field?: string;
  requestId?: string;
  retryAfter?: number;
  idempotencyKey?: string;
  rateLimit?: RateLimit;
  raw?: unknown;
  cause?: unknown;
}

/**
 * Thrown for every failed call. Branch on `errorCode`, never on `message`: the message is for people
 * and is reworded freely.
 *
 * SDK-side codes, when no answer came back: `network_error`, `timeout`, `unknown`.
 */
export class GhalaError extends Error {
  /** The stable error code, such as `insufficient_funds`. */
  readonly errorCode: string;
  /** The HTTP status, or 0 when the request never got an answer. */
  readonly status: number;
  /** True only when repeating the same request could work. */
  readonly retryable: boolean;
  /** The input to mark, when the error names one. */
  readonly field?: string;
  /** Quote this to support. */
  readonly requestId?: string;
  /** Seconds to wait, on a rate limit. */
  readonly retryAfter?: number;
  /** The key the failed request used, generated or yours. Pass it back when you retry yourself. */
  readonly idempotencyKey?: string;
  readonly rateLimit?: RateLimit;
  /** The decoded error body, when there was one. */
  readonly raw?: unknown;

  constructor(options: GhalaErrorOptions) {
    super(options.message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = "GhalaError";
    this.errorCode = options.errorCode ?? "unknown";
    this.status = options.status;
    this.retryable = options.retryable ?? false;
    this.field = options.field;
    this.requestId = options.requestId;
    this.retryAfter = options.retryAfter;
    this.idempotencyKey = options.idempotencyKey;
    this.rateLimit = options.rateLimit;
    this.raw = options.raw;
  }

  /** Builds the error from a decoded error envelope: {code, message, error: {code, reason, field, retryable, request_id}}. */
  static fromResponse(
    status: number,
    body: unknown,
    extra: { requestId?: string; retryAfter?: number; idempotencyKey?: string; rateLimit?: RateLimit } = {},
  ): GhalaError {
    const envelope = isRecord(body) ? body : {};
    const error = isRecord(envelope.error) ? envelope.error : {};
    const errorCode = String(error.code ?? envelope.code ?? "unknown");
    const message = String(error.reason ?? envelope.message ?? `Ghala answered HTTP ${status}`);
    const options: GhalaErrorOptions = {
      message,
      status,
      errorCode,
      retryable: error.retryable === true,
      field: typeof error.field === "string" ? error.field : undefined,
      requestId: typeof error.request_id === "string" ? error.request_id : extra.requestId,
      retryAfter: extra.retryAfter,
      idempotencyKey: extra.idempotencyKey,
      rateLimit: extra.rateLimit,
      raw: body,
    };
    if (status === 401 || status === 403) return new GhalaAuthenticationError(options);
    if (status === 429) return new GhalaRateLimitError(options);
    return new GhalaError(options);
  }
}

/** 401 or 403: the key is missing, wrong, revoked, or lacks the scope. */
export class GhalaAuthenticationError extends GhalaError {
  constructor(options: GhalaErrorOptions) {
    super(options);
    this.name = "GhalaAuthenticationError";
  }
}

/** 429. `retryAfter` says how many seconds to wait. */
export class GhalaRateLimitError extends GhalaError {
  constructor(options: GhalaErrorOptions) {
    super(options);
    this.name = "GhalaRateLimitError";
  }
}

/** A webhook delivery that is not valid. Not an API failure, so it is not a GhalaError. */
export class GhalaWebhookVerificationError extends Error {
  readonly errorCode = "webhook_verification";

  constructor(message: string) {
    super(message);
    this.name = "GhalaWebhookVerificationError";
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
