import { describe, expect, it } from "vitest";
import { blockSchema } from "./block-schema";
import type { Condition } from "./app/types/kestrel";

describe("a required block field with a condition", () => {
  it("refuses at build time a condition the schema cannot state, naming the block and the field", () => {
    const build = (condition: Condition) => () => blockSchema([{ name: "teaser", fields: { url: { type: "text", required: true, unique: false, condition } } }]);
    expect(build({ field: "a", op: { gt: "m" } })).toThrow(/Block "teaser": the required field "url" cannot be checked by the server, because its condition compares "a" with gt to a string/);
    expect(build({ field: "../a" })).toThrow(/refers to "\.\.\/a", which is not a field beside it/);
    expect(build({ field: "a", op: { regexp: "(?<" } })).toThrow(/not a pattern the server can check/);
  });

  it("leaves a condition on an optional field out of the schema", () => {
    expect(() => blockSchema([{ name: "teaser", fields: { url: { type: "text", required: false, unique: false, condition: { field: "a", op: { gt: "m" } } } } }])).not.toThrow();
  });
});
