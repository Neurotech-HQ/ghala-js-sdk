import type { Answer, Meta } from "../types.js";

/** Attaches meta and raw as hidden properties, so the answer logs and serialises as its fields only. */
export function answer<T extends object>(fields: T, raw: Record<string, unknown>, meta: Meta): Answer<T> {
  Object.defineProperty(fields, "meta", { value: meta, enumerable: false });
  Object.defineProperty(fields, "raw", { value: raw, enumerable: false });
  return Object.freeze(fields) as Answer<T>;
}
