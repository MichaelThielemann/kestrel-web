import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createValidator, type Validator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { evaluateCondition } from "../layers/admin/app/utils/kestrel/condition";
import { blockSchema } from "../layers/core/block-schema";
import type { Condition, SerializedBlock } from "../layers/core/app/types/kestrel";

const root = dirname(fileURLToPath(import.meta.url));

const conditions: Condition[] = [
  { field: "a" },
  { field: "a", is: "x" },
  { field: "a", is: null },
  { field: "./a", is: 5 },
  { field: "a", op: { eq: "x" } },
  { field: "a", op: { ne: "x" } },
  { field: "a", op: { gt: 5 } },
  { field: "a", op: { gte: 5 } },
  { field: "a", op: { lt: 5 } },
  { field: "a", op: { lte: 5 } },
  { field: "a", op: { gte: 0, lt: 10 } },
  { field: "a", op: { in: ["x", 5] } },
  { field: "a", op: { in: [] } },
  { field: "a", op: { notIn: ["x"] } },
  { field: "a", op: { notIn: [] } },
  { field: "a", op: { regexp: "^x" } },
  { field: "a", op: { regexp: "^\\p{Lu}" } },
  { field: "a", op: { regexp: "^.$" } },
  { field: "a", op: { regexp: "^[\\u{1F600}-\\u{1F64F}]" } },
  { field: "a", op: { empty: true } },
  { field: "a", op: { empty: false } },
  { and: [{ field: "a", is: "x" }, { field: "b" }] },
  { or: [{ field: "a", is: "y" }, { field: "b", is: "x" }] },
  { or: [] },
  { and: [] },
  { not: { field: "a", op: { in: ["x", "y"] } } },
];

const values: unknown[] = [undefined, null, "", "x", "y", "xyz", "Äb", "äb", "😀", 0, 5, 10, true, [], ["x"]];
const samples: Record<string, unknown>[] = values.flatMap((a) => [undefined, "x"].map((b) => ({ ...(a === undefined ? {} : { a }), ...(b === undefined ? {} : { b }) })));

const defaults = values.filter((value) => value !== undefined);

const blockWith = (name: string, condition: Condition, fallback?: unknown): SerializedBlock => ({
  name,
  fields: {
    a: { type: "json", required: false, unique: false, ...(fallback === undefined ? {} : { default: fallback }) },
    b: { type: "json", required: false, unique: false },
    target: { type: "text", required: true, unique: false, condition },
  },
});

const blocks: SerializedBlock[] = conditions.flatMap((condition, i) => [blockWith(`c${String(i)}`, condition), ...defaults.map((fallback, d) => blockWith(`c${String(i)}d${String(d)}`, condition, fallback))]);

let validator: Validator;

beforeAll(async () => {
  validator = await createValidator({ schemas: { "pages.body": blockSchema(blocks) }, maxDepth: 32, maxNodes: 20_000 }, root, silentLogger);
});

afterAll(() => {
  validator.close();
});

const stands = (type: string, props: Record<string, unknown>): boolean => {
  const body = [{ type, props }];
  return validator.check("pages.body", body).ok && validator.gaps("pages.body", body, 0).total === 0;
};

const accepts = (i: number, props: Record<string, unknown>): boolean => stands(`c${String(i)}`, props);

describe("a required block field with a condition", () => {
  it("is required by the server exactly where the admin shows it, Unicode patterns and astral characters included", () => {
    const mismatches: string[] = [];
    conditions.forEach((condition, i) => {
      for (const sample of samples) {
        const shown = evaluateCondition(condition, sample);
        if (accepts(i, { ...sample, target: null }) === shown) mismatches.push(`${JSON.stringify(condition)} with ${JSON.stringify(sample)}`);
        if (!accepts(i, { ...sample, target: "filled" })) mismatches.push(`${JSON.stringify(condition)} refuses a filled field with ${JSON.stringify(sample)}`);
      }
    });
    expect(mismatches).toEqual([]);
  });

  it("is judged by the default of a field that is not stored, as the admin and the component read it", () => {
    const mismatches: string[] = [];
    conditions.forEach((condition, i) => {
      defaults.forEach((fallback, d) => {
        for (const sample of samples) {
          const shown = evaluateCondition(condition, { a: fallback, ...sample });
          const accepted = stands(`c${String(i)}d${String(d)}`, sample);
          if (accepted === shown) mismatches.push(`${JSON.stringify(condition)} with ${JSON.stringify(sample)} and the default ${JSON.stringify(fallback)}`);
        }
      });
    });
    expect(mismatches).toEqual([]);
  });

  it("may be left out while hidden and must be present while shown", () => {
    const shownWhenX = conditions.findIndex((condition) => "field" in condition && condition.is === "x");
    expect(accepts(shownWhenX, { a: "y" })).toBe(true);
    expect(accepts(shownWhenX, { a: "x" })).toBe(false);
  });
});
