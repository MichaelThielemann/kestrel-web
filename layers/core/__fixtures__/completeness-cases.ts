import type { SerializedBlock, SerializedField } from "../app/types/kestrel";

const text = (extra: Partial<SerializedField> = {}): SerializedField => ({ type: "text", required: true, unique: false, ...extra });
const optional: SerializedField = { type: "text", required: false, unique: false };
const toggle: SerializedField = { type: "boolean", required: false, unique: false };
const rows = (fields: Record<string, SerializedField>, extra: Partial<SerializedField> = {}): SerializedField => ({ type: "repeater", required: false, unique: false, options: { fields }, ...extra });

export const completenessBlocks: SerializedBlock[] = [
  { name: "teaser", fields: { title: text(), intro: optional, tags: { type: "choice", required: true, unique: false, options: { multiple: true, choices: [{ value: "a" }] } } } },
  { name: "lead", fields: { title: text({ default: "Hello" }), more: toggle, label: text({ condition: { field: "more", is: true } }) } },
  { name: "list", fields: { items: rows({ name: text(), links: rows({ url: text() }), note: optional }) } },
  { name: "span", fields: { when: { type: "dateRange", required: true, unique: false }, maybe: { type: "dateRange", required: false, unique: false } } },
  { name: "columns", slots: ["left", "right"], fields: { heading: optional } },
];

export interface CompletenessCase {
  name: string;
  body: unknown[];
  expected: string[];
}

export const completenessCases: CompletenessCase[] = [
  { name: "empty values of required props", body: [{ type: "teaser", props: { title: "", tags: [] } }], expected: ["/0/props/tags", "/0/props/title"] },
  { name: "missing and null props", body: [{ type: "teaser", props: { title: null } }], expected: ["/0/props/tags", "/0/props/title"] },
  { name: "a filled block", body: [{ type: "teaser", props: { title: "x", tags: ["a"] } }], expected: [] },
  { name: "a default fills a missing prop but not an emptied one", body: [{ type: "lead", props: {} }, { type: "lead", props: { title: "" } }], expected: ["/1/props/title"] },
  { name: "a condition that holds", body: [{ type: "lead", props: { more: true } }], expected: ["/0/props/label"] },
  { name: "a condition that does not hold", body: [{ type: "lead", props: { more: false, label: "" } }], expected: [] },
  { name: "rows at depth two", body: [{ type: "list", props: { items: [{ name: "a", links: [{ url: "u" }, { url: "" }] }, { links: [] }] } }], expected: ["/0/props/items/0/links/1/url", "/0/props/items/1/name"] },
  { name: "one end of a required date range", body: [{ type: "span", props: { when: { from: 1, to: null }, maybe: { from: 1, to: null } } }], expected: ["/0/props/when/to"] },
  { name: "a block in a slot", body: [{ type: "columns", props: {}, slots: { right: [{ type: "teaser", props: { title: "x" } }] } }], expected: ["/0/slots/right/0/props/tags"] },
  { name: "a hidden block", body: [{ type: "teaser", hidden: true, props: {} }, { type: "teaser", props: { title: "x", tags: ["a"] } }], expected: [] },
  { name: "a block in a slot of a hidden block", body: [{ type: "columns", hidden: true, props: {}, slots: { left: [{ type: "teaser", props: {} }] } }], expected: [] },
  { name: "a hidden block in a slot beside a shown one", body: [{ type: "columns", props: {}, slots: { left: [{ type: "teaser", hidden: true, props: {} }, { type: "teaser", props: { tags: ["a"] } }] } }], expected: ["/0/slots/left/1/props/title"] },
];
