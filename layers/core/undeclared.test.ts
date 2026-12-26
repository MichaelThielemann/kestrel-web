import { describe, expect, it } from "vitest";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { undeclaredLossIn, type DeclaredModel } from "./undeclared";

const text: SerializedField = { type: "text", required: false, unique: false, localized: false };
const card: SerializedBlock = { name: "card", label: "Card", fields: { text }, slots: ["main"] };
const model: DeclaredModel = {
  fields: { title: text, link: { schema: { type: "object", properties: { url: {} }, additionalProperties: false } } },
  blocksField: "body",
  blocks: [card],
  fieldTypes: {},
};
const cardOf = (id: string, props: Record<string, unknown> = {}, more: Record<string, unknown> = {}) => ({ id, type: "card", props, ...more });

describe("undeclaredLossIn", () => {
  it("counts what a write takes from the blocks and from a field with a schema, empty values included", () => {
    const stored = { title: "T", link: { url: "/a", icon: "x" }, body: [cardOf("a", { old: "", older: 1 }), { id: "g", type: "banner", props: { text: "x" } }] };
    expect(undeclaredLossIn(stored, { title: "New", link: { url: "/a" }, body: [cardOf("a")] }, model)).toMatchObject({ total: 4, unhidden: 0 });
    expect(undeclaredLossIn(stored, { body: [cardOf("a", { older: 1 }), stored.body[1]] }, model)).toMatchObject({ total: 1, places: [{ path: "/body/0/props/old", kind: "member", name: "old" }] });
  });

  it("finds nothing where the write keeps every part or leaves the field alone", () => {
    const stored = { body: [cardOf("a", { old: 1 })] };
    expect(undeclaredLossIn(stored, { title: "New" }, model)).toBeNull();
    expect(undeclaredLossIn(stored, { body: [cardOf("a", { old: 1, text: "b" })] }, model)).toBeNull();
  });

  it("counts a block that comes out of a hidden one whose type is gone as visible", () => {
    const stored = { body: [{ id: "g", type: "banner", hidden: true, slots: { main: [cardOf("a")] } }] };
    expect(undeclaredLossIn(stored, { body: [cardOf("a")] }, model)).toMatchObject({ total: 1, unhidden: 1 });
  });
});
