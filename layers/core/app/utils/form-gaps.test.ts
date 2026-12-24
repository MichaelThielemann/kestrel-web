import { describe, expect, it } from "vitest";
import type { SerializedField } from "../types/kestrel";
import { formGaps } from "./form-gaps";

const field = (type: SerializedField["type"], extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: true, unique: false, ...extra });

const fields: Record<string, SerializedField> = {
  title: field("text"),
  external: field("boolean", { required: false }),
  url: field("text", { condition: { field: "external", is: true } }),
  links: field("repeater", { required: false, options: { fields: { label: field("text") } } }),
  when: field("dateRange"),
  body: field("blocks", { required: false }),
};

const gaps = (values: Record<string, unknown>, limit?: number) => formGaps({ fields, blocks: [], blocksField: "body" }, values, limit);

describe("formGaps", () => {
  it("names the fields of the page, the rows inside them and the ends of a date range", () => {
    expect(gaps({ title: "", links: [{ label: "a" }, {}], when: { from: 1, to: null } })).toEqual({ paths: ["/title", "/links/1/label", "/when/to"], total: 3 });
  });

  it("does not require a field its condition hides", () => {
    expect(gaps({ title: "x", external: false, url: "", when: { from: 1, to: 2 } }).paths).toEqual([]);
    expect(gaps({ title: "x", external: true, url: "", when: { from: 1, to: 2 } }).paths).toEqual(["/url"]);
  });

  it("counts every place and names the first ones", () => {
    expect(gaps({ links: [{}, {}] }, 2)).toEqual({ paths: ["/title", "/links/0/label"], total: 4 });
  });
});
