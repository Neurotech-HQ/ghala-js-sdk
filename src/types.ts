/** The request budget for the current window, from the X-RateLimit headers. */
export interface RateLimit {
  limit: number;
  remaining: number;
  /** Unix seconds when the window resets. */
  resetsAt: number;
}

/** What came with an answer besides its body. */
export interface Meta {
  status: number;
  /** Quote this to support. */
  requestId?: string;
  /** The key the call was sent with, when it was a send. */
  idempotencyKey?: string;
  /** True when Ghala answered from an earlier call with the same key and sent nothing new. */
  replayed: boolean;
  rateLimit?: RateLimit;
}

/**
 * Every answer carries `meta` and `raw`. Both are hidden from JSON.stringify and console.log, so an answer
 * logs as its fields only. `raw` is the body exactly as the API sent it, with its own snake_case names, and keeps
 * any field the API adds before this SDK has a property for it.
 */
export type Answer<T> = T & { readonly meta: Meta; readonly raw: Record<string, unknown> };

export interface Message {
  id: string;
  phone: string;
  channel: string;
  /** queued, sent, delivered, read, failed, expired, received or unknown. */
  status: string;
  body: string | null;
  from: string | null;
  parts: number;
  priceMinor: number;
  /** True when a test key sent it. */
  test: boolean;
  /** True when it went through the real sandbox, not the simulator. */
  sandbox: boolean;
  /** outbound or inbound. */
  direction: string;
  error: string | null;
  campaignId: string | null;
  requestId: string | null;
  providerMessageId: string | null;
  createdAt: string | null;
  submittedAt: string | null;
  deliveredAt: string | null;
  readAt: string | null;
  failedAt: string | null;
}

export interface SendResult {
  /** Empty for a channel that answers without one. */
  jobId: string;
  status: string;
  messages: Message[];
  /** Numbers Ghala could not read as phone numbers. */
  invalid: string[];
  /** Numbers that opted out. Nothing was sent to them and nothing was charged. */
  suppressed: string[];
  /** Numbers listed twice in `to`. They were sent once. */
  duplicates: string[];
  parts: number;
  chargedMinor: number;
}

export interface Contact {
  id: string;
  phone: string;
  name: string | null;
  email: string | null;
  attributes: Record<string, unknown>;
  optedInAt: string | null;
  optInSource: string | null;
  /** Why messages to this number are held back, when they are. */
  suppression: string | null;
  createdAt: string | null;
  updatedAt: string | null;
}

/** What `contacts.create` answers: the contact, and whether this call made it or merged into one. */
export interface UpsertedContact extends Contact {
  wasCreated: boolean;
}

export interface OtpSent {
  otpId: string;
  expiresAt: string;
  /** One row per channel tried, with its status. */
  channels: Array<Record<string, unknown>>;
}

export interface OtpVerified {
  otpId: string;
  verified: boolean;
  purpose: string;
  identifier: string;
  channel: string;
  verifiedAt: string;
}

/** Money is an integer in minor units. `availableMinor` is what can still be spent. */
export interface WalletBalance {
  currency: string;
  balanceMinor: number;
  reservedMinor: number;
  availableMinor: number;
  rateMinorPerPart: number;
}

export interface LedgerEntry {
  id: string;
  kind: string;
  /** Negative for a charge, positive for a top-up. */
  amountMinor: number;
  balanceAfterMinor: number;
  memo: string | null;
  referenceType: string | null;
  referenceId: string | null;
  createdAt: string | null;
}

/** An answer with no fixed shape of its own, such as an import report or a template list. */
export type Loose = Record<string, unknown>;

/**
 * Request fields. Name them in camelCase (`otpId`, `groupIds`) or as the API does (`otp_id`): the top-level
 * keys are converted, and nested values (`attributes`, `template`) are sent exactly as you give them.
 */
export type Params = Record<string, unknown>;

export interface SendMessageParams extends Params {
  /** sms, whatsapp or instagram. */
  channel: string;
  /** The sender ID (SMS) or the number (WhatsApp). */
  from?: string;
  /** One number, or up to 1,000. */
  to: string | string[];
  /** Defaults to `text` when you give `text`, and `template` when you give `template`. */
  type?: string;
  text?: string;
  template?: { name: string; language?: string; params?: string[] };
}

export interface SendOtpParams extends Params {
  identifier: string;
  channels?: string[];
  purpose?: string;
  ttlSeconds?: number;
}

export interface VerifyOtpParams extends Params {
  code: string;
  otpId?: string;
  identifier?: string;
  purpose?: string;
}

export interface ContactParams extends Params {
  phone: string;
  name?: string;
  email?: string;
  attributes?: Record<string, unknown>;
  groupIds?: string[];
  optInSource?: string;
}

export interface RequestOptions {
  /**
   * Tie this to what you send for, such as "order-1042-ready": a retry with the same key never sends twice.
   * 1 to 255 visible ASCII characters, kept for 24 hours. Without one the SDK makes a key and reuses it on its
   * own retries.
   */
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export type FetchLike = (input: string, init?: Record<string, unknown>) => Promise<Response>;

export interface GhalaOptions {
  /** A ghala_test_ or ghala_live_ key. Defaults to the GHALA_KEY environment variable. */
  apiKey?: string;
  /** Defaults to GHALA_API_URL, then https://api.ghala.io. */
  baseUrl?: string;
  /** Milliseconds to wait for an answer. Default 30000. */
  timeoutMs?: number;
  /** How often a retryable failure is repeated. Default 2; 0 turns retries off. */
  maxRetries?: number;
  /** Your own fetch, for a proxy or for tests. Defaults to the global fetch. */
  fetch?: FetchLike;
  /** Replaces the pause between retries. Mostly for tests. */
  sleep?: (ms: number) => Promise<void>;
  /**
   * An API key in a browser is visible to everyone who opens the page. The client refuses to start there
   * unless you set this, and you should not: call Ghala from your server.
   */
  dangerouslyAllowBrowser?: boolean;
}
