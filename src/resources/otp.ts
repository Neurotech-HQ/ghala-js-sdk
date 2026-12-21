import { toWire } from "../internal/keys.js";
import { toOtpSent, toOtpVerified } from "../models.js";
import type { Answer, OtpSent, OtpVerified, Params, RequestOptions, SendOtpParams, VerifyOtpParams } from "../types.js";
import { Resource } from "./resource.js";

/** One-time codes. Ghala makes the code, sends it and checks it; your system never stores it. */
export class OtpResource extends Resource {
  /**
   * Sends a 6-digit code. Needs a key with otp:send.
   *
   * { identifier: "255712345678", channels: ["whatsapp", "sms"], purpose: "login" }
   */
  async send(params: SendOtpParams, options: RequestOptions = {}): Promise<Answer<OtpSent>> {
    const { data, meta } = await this.http.call({
      method: "POST",
      path: "/v1/otp",
      body: toWire(params),
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
      signal: options.signal,
    });
    return toOtpSent(data, meta);
  }

  /** Sends the open code again, by otpId or by identifier and purpose. Too soon is 429 resend_too_soon. */
  async resend(params: Params, options: RequestOptions = {}): Promise<Answer<OtpSent>> {
    const { data, meta } = await this.http.call({ method: "POST", path: "/v1/otp/resend", body: toWire(params), signal: options.signal });
    return toOtpSent(data, meta);
  }

  /**
   * Checks a code. Needs a key with otp:verify, which spends nothing. A wrong, expired or used code throws a
   * GhalaError with errorCode "invalid_code"; the tries left are in `error.raw.error.attempts_left`.
   *
   * { otpId: sent.otpId, code: "482913" }
   * { identifier: "255712345678", purpose: "login", code: "482913" }
   */
  async verify(params: VerifyOtpParams, options: RequestOptions = {}): Promise<Answer<OtpVerified>> {
    const { data, meta } = await this.http.call({ method: "POST", path: "/v1/otp/verify", body: toWire(params), signal: options.signal });
    return toOtpVerified(data, meta);
  }
}
