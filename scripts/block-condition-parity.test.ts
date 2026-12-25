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

const rewritten: [string, string[]][] = [
  ["^\\u0041", ["A", "B", "u0041"]],
  ["^\\uD83D\\uDE00$", ["😀", "😁"]],
  ["^[\\uD83D\\uDE00-\\uD83D\\uDE4F]+$", ["😀🙏", "🚀"]],
  ["^\\u{41}[\\u{42}-\\u{44}]", ["AC", "AE"]],
  ["^(?<year>\\d{4})-(?<m\u00E4>\\d\\d)$", ["2026-01", "2026-1"]],
  ["^a\\sb$", ["a b", "a\tb", "a\vb", "a\u00A0b", "a\u2028b", "a\u3000b", "a\uFEFFb", "a\u0085b", "a\u200Bb", "ab"]],
  ["^\\S+$", ["ab", "a b", "a\u00A0b", "a\u200Bb", "a\uFEFF"]],
  ["^[\\s,]+$", [" ,\u00A0", "a"]],
  ["^[^\\s,]+$", ["ab", "a b", "a\u00A0b", "a,b"]],
  ["^[\\S]+$", ["ab😀", "a b", "a\u2003"]],
  ["^[^\\S\\n]+$", [" \t\u00A0", " \n", "a"]],
  ["^[\\s\\S]*$", ["a\n\u2028😀"]],
  ["^.$", ["a", "😀", "\n", "\r", "\u2028", "\u2029", "\u0085"]],
  ["^[.]$", [".", "a"]],
  ["^[^]+$", ["a\n\r😀", ""]],
  ["a[]", ["a", "a]"]],
  ["^\\cJ$", ["\n", "J"]],
  ["^[\\b]\\0$", ["\b\0", "b0"]],
  ["\\bfoo\\b", ["a foo!", "afoo", "äfoo"]],
  ["^\\p{Letter}+$", ["aä", "a1"]],
  ["^\\P{gc=Decimal_Number}+$", ["ab", "a1", "\u0663"]],
  ["^[\\p{General_Category=Lu}\\p{punct}]+$", ["A!", "a!"]],
  ["^\\p{Script=Greek}+$", ["αβ", "ab"]],
  ["^[^\\p{sc=Cyrillic}]+$", ["ab", "a\u0431"]],
  ["^\\p{Any}\\p{ASCII}$", ["😀a", "aä"]],
  ["^[[:alpha:]$", [":", "[", "a", "b", "]"]],
  ["^[a-c-e]+$", ["ab-e", "d"]],
  ["^[-a][b-]$", ["-b", "a-", "c-"]],
  ["^[--0]$", ["-", ".", "0", "1"]],
  ["^\\/\\.\\$\\x41[\\-\\]]$", ["/.$A-", "/.$A]", "/a$A-"]],
  ["^a{2,3}?(?:b|c)*(d)?$", ["aabcbd", "abd"]],
];

const refused: [string, string][] = [
  ["a(?=b)", "look-ahead"],
  ["a(?!b)", "look-ahead"],
  ["(?<=a)b", "look-behind"],
  ["(?<!a)b", "look-behind"],
  ["(a)\\1", "back-reference"],
  ["(?<x>a)\\k<x>", "back-reference"],
  ["\\p{Emoji}", "\\p{Emoji}"],
  ["\\p{Script_Extensions=Greek}", "\\p{Script_Extensions=Greek}"],
  ["\\p{Script=Grek}", "invalid character class range"],
  ["\\uD800", "surrogate"],
  ["a{1001}", "invalid repeat count"],
  ["(?:a{100}){11}", "invalid repeat count"],
];

const row = (pattern: string, required: boolean): SerializedBlock[] => [blockWith("hero", { field: "a", op: { regexp: pattern } })].map((block) => ({
  ...block,
  fields: { ...block.fields, target: { type: "text", required, unique: false, condition: { field: "a", op: { regexp: pattern } } } },
}));

describe("a pattern that RE2 reads differently from JavaScript", () => {
  it.each(rewritten)("is checked by the server as the admin reads /%s/", async (pattern, texts) => {
    const own = await createValidator({ schemas: { "pages.body": blockSchema(row(pattern, true)) }, maxDepth: 32, maxNodes: 1000 }, root, silentLogger);
    const shown = texts.map((a) => evaluateCondition({ field: "a", op: { regexp: pattern } }, { a }));
    const required = texts.map((a) => own.gaps("pages.body", [{ type: "hero", props: { a, target: null } }], 0).total > 0);
    own.close();
    expect(required).toEqual(shown);
  });

  it.each(refused)("refuses the build for /%s/ on a required field, naming block, field and cause", (pattern, cause) => {
    const build = (): unknown => blockSchema(row(pattern, true));
    expect(build).toThrow('Block "hero": the required field "target" cannot be checked by the server, because its condition matches "a" against /');
    expect(build).toThrow(cause);
  });

  it.each(refused)("leaves /%s/ to the admin on an optional field", (pattern) => {
    expect(() => blockSchema(row(pattern, false))).not.toThrow();
  });
});
