import { isRecord } from "../errors.js";

const CAMEL = /[A-Z]/g;

/** otpId -> otp_id. Names that are already snake_case pass through. */
export function toSnake(name: string): string {
  return name.replace(CAMEL, (c) => `_${c.toLowerCase()}`);
}

/** Converts the top-level keys only. Nested values (attributes, template) are sent as given. */
export function toWire(params: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    out[toSnake(key)] = value;
  }
  return out;
}

export function str(raw: Record<string, unknown>, key: string): string | null {
  const v = raw[key];
  return typeof v === "string" || typeof v === "number" ? String(v) : null;
}

export function num(raw: Record<string, unknown>, key: string): number {
  const v = raw[key];
  return typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : 0;
}

export function strs(raw: Record<string, unknown>, key: string): string[] {
  const v = raw[key];
  return Array.isArray(v) ? v.map(String) : [];
}

export function rec(raw: Record<string, unknown>, key: string): Record<string, unknown> {
  const v = raw[key];
  return isRecord(v) ? v : {};
}
