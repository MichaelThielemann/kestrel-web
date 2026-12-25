import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { describe, expect, it } from "vitest";
import { checkPreset, definePreset } from "./index";
import type { PresetOptions } from "./index";

const modules = [
  { use: "@michaelthielemann/kestrel-authn-multi" },
  { use: "@michaelthielemann/kestrel-authz-roles" },
  { use: "@michaelthielemann/kestrel-content-default" },
  { use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas: {} } },
  { use: "@michaelthielemann/kestrel-media-default" },
  { use: "@michaelthielemann/kestrel-events-inmemory" },
  { use: "@michaelthielemann/kestrel-ratelimit-memory" },
  { use: "@michaelthielemann/kestrel-events-direct" },
];

const collections = {
  speakers: { kind: "multi", fields: { name: { type: "text" } } },
  talks: { kind: "multi", fields: { speaker: { type: "ref", to: "speakers" }, poster: { type: "ref", to: "media" }, extra: { type: "json" }, note: { type: "text" } } },
};

function options(fieldOverrides: Record<string, unknown>): PresetOptions {
  return boundaryCast<PresetOptions>({ modules, features: [], unlimitedLogin: true, collections, collectionsUi: { talks: { label: { singular: "Talk", plural: "Talks" }, fieldOverrides } } }, "json");
}

function relationProblems(fieldOverrides: Record<string, unknown>) {
  return checkPreset(options(fieldOverrides)).problems.filter((problem) => problem.code.startsWith("preset/relation-"));
}

describe("relation settings of a collection field override", () => {
  it("refuses a relation with many, which the content model cannot store", () => {
    const found = relationProblems({ speaker: { relation: { many: true } } });
    expect(found).toEqual([
      {
        code: "preset/relation-many",
        message: 'preset: collectionsUi "talks" field "speaker" sets relation.many, but a collection field stores one id',
        hint: "remove many; keep a list in a block prop or a repeater row",
      },
    ]);
    expect(() => definePreset(options({ speaker: { relation: { many: true } } }))).toThrow(`${found[0]?.message}\n  hint: ${found[0]?.hint}`);
  });

  it.each([
    ["extra", "json"],
    ["note", "text"],
    ["poster", "ref to media"],
  ])("refuses the field %s (%s) shown as a relation, which would have no target", (field, stored) => {
    const override = { [field]: { type: "relation", relation: { collection: "speakers", many: true } } };
    expect(relationProblems(override)).toEqual([
      {
        code: "preset/relation-without-reference",
        message: `preset: collectionsUi "talks" field "${field}" is shown as "relation", but the model stores it as ${stored}, so the relation has no target collection`,
        hint: "declare the field as a ref to the target collection, or remove type and relation from the override",
      },
    ]);
    expect(() => definePreset(options(override))).toThrow(`field "${field}" is shown as "relation"`);
  });

  it.each([
    ["a ref with a label field", { speaker: { relation: { labelField: "name" } } }],
    ["a ref with many false", { speaker: { relation: { many: false } } }],
    ["a ref shown as a relation", { speaker: { type: "relation" } }],
    ["a relation with many in a repeater row", { extra: { type: "repeater", options: { fields: { speakers: { type: "relation", relation: { collection: "speakers", many: true } } } } } }],
  ])("accepts %s", (_, fieldOverrides) => {
    expect(relationProblems(fieldOverrides)).toEqual([]);
  });
});
