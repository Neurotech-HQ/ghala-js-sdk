import type { Meta } from "./types.js";

/**
 * One page of a list. Lists answer {data, has_more, next_cursor}.
 *
 * Iterate it with `for await` to walk this page and every page after it, fetched as you go:
 *
 *     for await (const message of await ghala.messages.list({ status: "failed" })) { ... }
 */
export class Page<T> implements AsyncIterable<T> {
  constructor(
    readonly items: T[],
    readonly hasMore: boolean,
    readonly nextCursor: string | null,
    readonly meta: Meta,
    private readonly fetchNext: ((cursor: string) => Promise<Page<T>>) | null,
  ) {}

  hasNextPage(): boolean {
    return this.hasMore && this.nextCursor !== null && this.fetchNext !== null;
  }

  /** The page after this one, or null on the last page. */
  async nextPage(): Promise<Page<T> | null> {
    if (!this.hasNextPage() || this.fetchNext === null || this.nextCursor === null) return null;
    return this.fetchNext(this.nextCursor);
  }

  async *[Symbol.asyncIterator](): AsyncGenerator<T, void, undefined> {
    yield* this.items;
    let page = await this.nextPage();
    while (page !== null) {
      yield* page.items;
      page = await page.nextPage();
    }
  }

  /** Every item on this page and every page after it. The same as iterating the page itself. */
  autoPaginate(): AsyncGenerator<T, void, undefined> {
    return this[Symbol.asyncIterator]();
  }
}
