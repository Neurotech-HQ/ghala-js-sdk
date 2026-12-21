import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import * as models from "../src/models.js";
import { rig } from "./helpers.js";
import type { Ghala } from "../src/index.js";

// The SDK against spec/ghala.snapshot.json, which scripts/sync-spec.py builds from the real openapi.yaml.
// Offline. When the API changes, the CI job "Spec drift" fails first; these tests then show which SDK
// method or model has to follow.

interface Scope {
  covered: Record<string, string>;
  models: Record<string, { converter: string; map: Record<string, string>; raw_only: string[] }>;
}
interface OperationSnapshot {
  method: string;
  path: string;
  success: string[];
  body: string[];
  missing?: boolean;
}
interface Snapshot {
  operations: Record<string, OperationSnapshot>;
  schemas: Record<string, { required: string[]; properties: string[] }>;
  undecided_operations: string[];
  unknown_tags: string[];
}

const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, import.meta.url), "utf8")) as T;
const scope = read<Scope>("../spec/operations.json");
const snapshot = read<Snapshot>("../spec/ghala.snapshot.json");

const sms = { channel: "sms", from: "ACME", to: "255712345678", text: "Hi" };
const calls: Record<string, [(g: Ghala) => Promise<unknown>, unknown]> = {
  sendMessage: [(g) => g.messages.send(sms), {}],
  listMessages: [(g) => g.messages.list(), { data: [], has_more: false }],
  getMessage: [(g) => g.messages.get("abc"), {}],
  listMessageTemplates: [(g) => g.messages.templates(), { data: [] }],
  sendOTP: [(g) => g.otp.send({ identifier: "255712345678" }), {}],
  resendOTP: [(g) => g.otp.resend({ otpId: "o1" }), {}],
  verifyOTP: [(g) => g.otp.verify({ otpId: "o1", code: "1" }), {}],
  upsertContact: [(g) => g.contacts.create({ phone: "255712345678" }), {}],
  importContacts: [(g) => g.contacts.import({ contacts: [] }), {}],
  listContacts: [(g) => g.contacts.list(), { data: [], has_more: false }],
  getContact: [(g) => g.contacts.get("abc"), {}],
  replaceContact: [(g) => g.contacts.update("abc", { phone: "255712345678" }), {}],
  deleteContact: [(g) => g.contacts.delete("abc"), {}],
  getWallet: [(g) => g.wallet.balance(), {}],
  listLedger: [(g) => g.wallet.ledger(), { data: [], has_more: false }],
};

describe("spec contract", () => {
  it("maps every covered operation to a public SDK method", () => {
    const { ghala } = rig();
    for (const [operation, target] of Object.entries(scope.covered)) {
      const [resource, method] = target.split(".") as [keyof Ghala, string];
      const holder = ghala[resource] as unknown as Record<string, unknown>;
      expect(typeof holder[method], `${operation} maps to ${target}, which does not exist`).toBe("function");
    }
  });

  it("agrees with the snapshot about what is covered", () => {
    expect(Object.keys(snapshot.operations).sort()).toEqual(Object.keys(scope.covered).sort());
    expect(snapshot.undecided_operations, "The spec has operations nobody placed in spec/operations.json").toEqual([]);
    expect(snapshot.unknown_tags).toEqual([]);
    for (const [operation, details] of Object.entries(snapshot.operations)) {
      expect(details.missing, `${operation} is gone from the spec`).toBeUndefined();
    }
  });

  it("calls the method and path the spec gives, for every covered operation", async () => {
    expect(Object.keys(calls).sort()).toEqual(Object.keys(scope.covered).sort());
    for (const [operation, [call, body]] of Object.entries(calls)) {
      const spec = snapshot.operations[operation]!;
      const { ghala, http } = rig();
      http.reply(Number(spec.success[0]), body);
      await call(ghala);

      const request = http.requests[0]!;
      expect(request.method, `${operation}: method`).toBe(spec.method);
      expect(new URL(request.url).pathname, `${operation}: path`).toBe(spec.path.replace(/\{[^}]+\}/g, "abc"));
    }
  });

  it("sends a key with sends and none with reads", async () => {
    for (const operation of ["sendMessage", "sendOTP"]) {
      const { ghala, http } = rig();
      http.reply(201, {});
      await calls[operation]![0](ghala);
      expect(http.requests[0]!.headers["Idempotency-Key"], operation).toBeDefined();
    }
    for (const operation of ["getMessage", "getWallet", "listContacts", "verifyOTP"]) {
      const { ghala, http } = rig();
      http.reply(200, { data: [], has_more: false });
      await calls[operation]![0](ghala);
      expect(http.requests[0]!.headers["Idempotency-Key"], operation).toBeUndefined();
    }
  });

  it("types every field of an answer, or declares it raw only", () => {
    for (const [schema, model] of Object.entries(scope.models)) {
      const spec = snapshot.schemas[schema]!;
      const known = [...Object.keys(model.map), ...model.raw_only];

      for (const property of spec.properties) {
        expect(known, `${schema}.${property} is in the spec but neither typed nor raw_only in spec/operations.json`).toContain(property);
      }
      for (const property of known) {
        expect(spec.properties, `${schema}.${property} is mapped, but the spec no longer has it`).toContain(property);
      }
      for (const property of spec.required) {
        expect(known, `${schema}.${property} is required by the spec and not read by the SDK`).toContain(property);
      }

      // Each mapped name must come out of the real converter.
      const convert = (models as unknown as Record<string, (raw: Record<string, unknown>, meta: unknown) => object>)[model.converter];
      expect(convert, `${model.converter} is not exported by src/models.ts`).toBeTypeOf("function");
      const probe = Object.fromEntries(Object.keys(model.map).map((key) => [key, "x"]));
      const out = convert!(probe, { status: 200, replayed: false });
      for (const property of Object.values(model.map)) {
        expect(property in out, `${model.converter} has no property ${property}`).toBe(true);
      }
    }
  });

  it("only uses request fields the spec knows", () => {
    const used: Record<string, string[]> = {
      sendMessage: ["channel", "from", "to", "text", "type", "template"],
      upsertContact: ["phone", "name", "attributes"],
      importContacts: ["contacts"],
      sendOTP: ["identifier", "channels", "purpose"],
      resendOTP: ["otp_id"],
      verifyOTP: ["otp_id", "code", "identifier", "purpose"],
    };
    for (const [operation, fields] of Object.entries(used)) {
      for (const field of fields) {
        expect(snapshot.operations[operation]!.body, `${operation}: the spec has no body field ${field}`).toContain(field);
      }
    }
  });
});
