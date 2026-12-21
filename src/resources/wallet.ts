import { toLedgerEntry, toWalletBalance } from "../models.js";
import type { Page } from "../pagination.js";
import type { Answer, LedgerEntry, RequestOptions, WalletBalance } from "../types.js";
import { Resource } from "./resource.js";

/** The prepaid wallet. Money is an integer in minor units, in fields ending Minor. */
export class WalletResource extends Resource {
  /** The balance. Needs wallet:read. `availableMinor` is what can still be spent. */
  async balance(options: RequestOptions = {}): Promise<Answer<WalletBalance>> {
    const { data, meta } = await this.http.call({ method: "GET", path: "/v1/wallet", signal: options.signal });
    return toWalletBalance(data, meta);
  }

  /** Every charge and top-up, newest first. */
  ledger(query: Record<string, unknown> = {}, options: RequestOptions = {}): Promise<Page<Answer<LedgerEntry>>> {
    return this.page("/v1/wallet/ledger", query, toLedgerEntry, options.signal);
  }
}
