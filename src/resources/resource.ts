import type { HttpClient } from "../http.js";
import type { Answer, Meta } from "../types.js";
import { isRecord } from "../errors.js";
import { Page } from "../pagination.js";

export abstract class Resource {
  constructor(protected readonly http: HttpClient) {}

  /** A list call that knows how to fetch its next page. */
  protected async page<T>(
    path: string,
    query: Record<string, unknown>,
    map: (raw: Record<string, unknown>, meta: Meta) => Answer<T>,
    signal?: AbortSignal,
  ): Promise<Page<Answer<T>>> {
    const { data, meta } = await this.http.call({ method: "GET", path, query, signal });
    const rows = Array.isArray(data.data) ? data.data : Array.isArray(data.items) ? data.items : [];
    const items = rows.map((row) => map(isRecord(row) ? row : {}, meta));
    const cursor = typeof data.next_cursor === "string" && data.next_cursor !== "" ? data.next_cursor : null;
    return new Page(
      items,
      typeof data.has_more === "boolean" ? data.has_more : cursor !== null,
      cursor,
      meta,
      (next) => this.page(path, { ...query, cursor: next }, map, signal),
    );
  }
}
