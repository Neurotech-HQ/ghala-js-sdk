import { toWire } from "../internal/keys.js";
import { toLoose, toMessage, toSendResult } from "../models.js";
import type { Page } from "../pagination.js";
import type { Answer, Loose, Message, RequestOptions, SendMessageParams, SendResult } from "../types.js";
import { Resource } from "./resource.js";

/** One send for every channel: POST /v1/messages. */
export class MessagesResource extends Resource {
  /**
   * Sends one message body to up to 1,000 numbers.
   *
   * SMS:       { channel: "sms", from: "MYSHOP", to: "255712345678", text: "Your order is ready." }
   * WhatsApp:  { channel: "whatsapp", to: [...], template: { name: "order_update", language: "en", params: ["Amani", "1042"] } }
   *
   * `to` may be one number or a list. `type` defaults to text when you give `text`, and to template when you give
   * `template`. Pass an idempotency key tied to what you send for ("order-1042-ready"): a retry with the same key
   * never sends twice. Without one the SDK makes a key, and reuses it on its own retries.
   */
  async send(params: SendMessageParams, options: RequestOptions = {}): Promise<Answer<SendResult>> {
    const body = toWire(params);
    if (body.to !== undefined && !Array.isArray(body.to)) body.to = [String(body.to)];
    if (body.type === undefined) {
      if (body.template !== undefined) body.type = "template";
      else if (body.text !== undefined) body.type = "text";
    }
    const { data, meta } = await this.http.call({
      method: "POST",
      path: "/v1/messages",
      body,
      idempotent: true,
      idempotencyKey: options.idempotencyKey,
      signal: options.signal,
    });
    return toSendResult(data, meta);
  }

  /**
   * Message history, newest first. Filters: status, channel, phone, campaignId, since, until, limit, cursor.
   * Iterate the page with `for await` to walk every page.
   */
  list(query: Record<string, unknown> = {}, options: RequestOptions = {}): Promise<Page<Answer<Message>>> {
    return this.page("/v1/messages", query, toMessage, options.signal);
  }

  /** Every message that matches, across pages. */
  async *each(query: Record<string, unknown> = {}, options: RequestOptions = {}): AsyncGenerator<Answer<Message>> {
    yield* await this.list(query, options);
  }

  /** One message, with its status. */
  async get(id: string, options: RequestOptions = {}): Promise<Answer<Message>> {
    const { data, meta } = await this.http.call({
      method: "GET",
      path: `/v1/messages/${encodeURIComponent(id)}`,
      signal: options.signal,
    });
    return toMessage(data, meta);
  }

  /** The WhatsApp templates you can send. */
  async templates(query: Record<string, unknown> = {}, options: RequestOptions = {}): Promise<Answer<Loose>> {
    const { data, meta } = await this.http.call({ method: "GET", path: "/v1/messages/templates", query, signal: options.signal });
    return toLoose(data, meta);
  }
}
