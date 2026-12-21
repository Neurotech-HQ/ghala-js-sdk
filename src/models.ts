import { answer } from "./internal/answer.js";
import { num, rec, str, strs } from "./internal/keys.js";
import type {
  Answer,
  Contact,
  LedgerEntry,
  Loose,
  Message,
  Meta,
  OtpSent,
  OtpVerified,
  SendResult,
  UpsertedContact,
  WalletBalance,
} from "./types.js";

type Raw = Record<string, unknown>;

export function toMessage(raw: Raw, meta: Meta): Answer<Message> {
  return answer<Message>(
    {
      id: str(raw, "id") ?? "",
      phone: str(raw, "phone") ?? "",
      channel: str(raw, "channel") ?? "",
      status: str(raw, "status") ?? "",
      body: str(raw, "body"),
      from: str(raw, "from") ?? str(raw, "sender_id"),
      parts: num(raw, "parts"),
      priceMinor: num(raw, "price_minor"),
      test: raw.test === true,
      sandbox: raw.sandbox === true,
      direction: str(raw, "direction") ?? "",
      error: str(raw, "error"),
      campaignId: str(raw, "campaign_id"),
      requestId: str(raw, "request_id"),
      providerMessageId: str(raw, "provider_message_id"),
      createdAt: str(raw, "created_at"),
      submittedAt: str(raw, "submitted_at"),
      deliveredAt: str(raw, "delivered_at"),
      readAt: str(raw, "read_at"),
      failedAt: str(raw, "failed_at"),
    },
    raw,
    meta,
  );
}

export function toSendResult(raw: Raw, meta: Meta): Answer<SendResult> {
  const rows = Array.isArray(raw.messages) ? raw.messages : [];
  return answer<SendResult>(
    {
      jobId: str(raw, "job_id") ?? "",
      status: str(raw, "status") ?? "",
      messages: rows.map((row) => toMessage(isObject(row) ? row : {}, meta)),
      invalid: strs(raw, "invalid"),
      suppressed: strs(raw, "suppressed"),
      duplicates: strs(raw, "duplicates"),
      parts: num(raw, "parts"),
      chargedMinor: num(raw, "charged_minor"),
    },
    raw,
    meta,
  );
}

function contactFields(raw: Raw): Contact {
  return {
    id: str(raw, "id") ?? "",
    phone: str(raw, "phone") ?? "",
    name: str(raw, "name"),
    email: str(raw, "email"),
    attributes: rec(raw, "attributes"),
    optedInAt: str(raw, "opted_in_at"),
    optInSource: str(raw, "opt_in_source"),
    suppression: str(raw, "suppression"),
    createdAt: str(raw, "created_at"),
    updatedAt: str(raw, "updated_at"),
  };
}

export function toContact(raw: Raw, meta: Meta): Answer<Contact> {
  return answer<Contact>(contactFields(raw), raw, meta);
}

export function toUpsertedContact(raw: Raw, meta: Meta): Answer<UpsertedContact> {
  return answer<UpsertedContact>({ ...contactFields(raw), wasCreated: meta.status === 201 }, raw, meta);
}

export function toOtpSent(raw: Raw, meta: Meta): Answer<OtpSent> {
  const rows = Array.isArray(raw.channels) ? raw.channels : [];
  return answer<OtpSent>(
    {
      otpId: str(raw, "otp_id") ?? "",
      expiresAt: str(raw, "expires_at") ?? "",
      channels: rows.filter(isObject),
    },
    raw,
    meta,
  );
}

export function toOtpVerified(raw: Raw, meta: Meta): Answer<OtpVerified> {
  return answer<OtpVerified>(
    {
      otpId: str(raw, "otp_id") ?? "",
      verified: raw.verified === true,
      purpose: str(raw, "purpose") ?? "",
      identifier: str(raw, "identifier") ?? "",
      channel: str(raw, "channel") ?? "",
      verifiedAt: str(raw, "verified_at") ?? "",
    },
    raw,
    meta,
  );
}

export function toWalletBalance(raw: Raw, meta: Meta): Answer<WalletBalance> {
  const wallet = rec(raw, "wallet");
  return answer<WalletBalance>(
    {
      currency: str(wallet, "currency") ?? "",
      balanceMinor: num(wallet, "balance_minor"),
      reservedMinor: num(wallet, "reserved_minor"),
      availableMinor: num(wallet, "available_minor"),
      rateMinorPerPart: num(raw, "rate_minor_per_part"),
    },
    raw,
    meta,
  );
}

export function toLedgerEntry(raw: Raw, meta: Meta): Answer<LedgerEntry> {
  return answer<LedgerEntry>(
    {
      id: str(raw, "id") ?? "",
      kind: str(raw, "kind") ?? "",
      amountMinor: num(raw, "amount_minor"),
      balanceAfterMinor: num(raw, "balance_after_minor"),
      memo: str(raw, "memo"),
      referenceType: str(raw, "reference_type"),
      referenceId: str(raw, "reference_id"),
      createdAt: str(raw, "created_at"),
    },
    raw,
    meta,
  );
}

export function toLoose(raw: Raw, meta: Meta): Answer<Loose> {
  return answer<Loose>({ ...raw }, raw, meta);
}

function isObject(value: unknown): value is Raw {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
