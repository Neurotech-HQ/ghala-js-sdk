import { toWire } from "../internal/keys.js";
import { toContact, toLoose, toUpsertedContact } from "../models.js";
import type { Page } from "../pagination.js";
import type { Answer, Contact, ContactParams, Loose, Params, RequestOptions, UpsertedContact } from "../types.js";
import { Resource } from "./resource.js";

export class ContactsResource extends Resource {
  /**
   * Creates a contact, or merges into the one with the same number. Needs contacts:write.
   * `wasCreated` on the answer tells the two apart.
   *
   * { phone: "255712345678", name: "Customer name", attributes: { city: "Dar es Salaam" } }
   */
  async create(params: ContactParams, options: RequestOptions = {}): Promise<Answer<UpsertedContact>> {
    const { data, meta } = await this.http.call({ method: "POST", path: "/v1/contacts", body: toWire(params), signal: options.signal });
    return toUpsertedContact(data, meta);
  }

  /**
   * Imports up to 10,000 rows. A row without a phone is reported in `failures`, not refused whole.
   *
   * { contacts: [{ phone: "...", name: "..." }], groupId: "..." }
   */
  async import(params: Params, options: RequestOptions = {}): Promise<Answer<Loose>> {
    const { data, meta } = await this.http.call({ method: "POST", path: "/v1/contacts/import", body: toWire(params), signal: options.signal });
    return toLoose(data, meta);
  }

  list(query: Record<string, unknown> = {}, options: RequestOptions = {}): Promise<Page<Answer<Contact>>> {
    return this.page("/v1/contacts", query, toContact, options.signal);
  }

  /** Every contact that matches, across pages. */
  async *each(query: Record<string, unknown> = {}, options: RequestOptions = {}): AsyncGenerator<Answer<Contact>> {
    yield* await this.list(query, options);
  }

  async get(id: string, options: RequestOptions = {}): Promise<Answer<Contact>> {
    const { data, meta } = await this.http.call({ method: "GET", path: `/v1/contacts/${encodeURIComponent(id)}`, signal: options.signal });
    return toContact(data, meta);
  }

  async update(id: string, params: ContactParams, options: RequestOptions = {}): Promise<Answer<Contact>> {
    const { data, meta } = await this.http.call({
      method: "PUT",
      path: `/v1/contacts/${encodeURIComponent(id)}`,
      body: toWire(params),
      signal: options.signal,
    });
    return toContact(data, meta);
  }

  async delete(id: string, options: RequestOptions = {}): Promise<Answer<Loose>> {
    const { data, meta } = await this.http.call({ method: "DELETE", path: `/v1/contacts/${encodeURIComponent(id)}`, signal: options.signal });
    return toLoose(data, meta);
  }
}
