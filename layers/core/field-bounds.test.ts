import { describe, expect, it } from "vitest";
import { itemBound, lengthBound, valueBound } from "./bound-keywords";
import { fieldBoundSchemas, mediaListAccept, referenceAccept } from "./field-bounds";
import { boundaryCast } from "@michaelthielemann/kestrel/cast";
import { checkPreset, presetSchemas, referenceAccept as presetReferenceAccept, type PresetOptions } from "./pipelines";

const types = {
  pages: {
    kind: "multi" as const,
    fields: {
      slug: { type: "slug" },
      title: { type: "text" },
      status: { type: "enum", options: ["draft", "finished", "published"] },
      body: { type: "json" },
      score: { type: "number" },
      tags: { type: "json" },
      gallery: { type: "json" },
      picks: { type: "json" },
      cover: { type: "ref", to: "media" },
      banner: { type: "ref", to: "media" },
      clip: { type: "ref", to: "media" },
      logo: { type: "ref", to: "media" },
      parent: { type: "ref", to: "pages" },
    },
  },
};

const ui = {
  pages: {
    fieldOverrides: {
      title: { options: { minLength: 2, maxLength: 80 } },
      score: { options: { min: 1, max: 10 } },
      tags: { type: "repeater", options: { min: 1, max: 4, fields: {} } },
      gallery: { type: "media", options: { multiple: true, max: 6 } },
      picks: { type: "choice", options: { multiple: true, max: 2, choices: [] } },
      cover: { options: { accept: ["video/*", "Image/PNG"] } },
      banner: { options: { accept: "any" } },
      clip: { options: { accept: "video" } },
    },
  },
};

describe("fieldBoundSchemas", () => {
  it("states maxLength of a text, min and max of a number and max of a list a json field is shown as", () => {
    expect(fieldBoundSchemas(types, ui)).toEqual({
      "pages.title": { type: ["string", "null"], maxLength: 80 },
      "pages.score": { type: ["number", "null"], minimum: 1, maximum: 10 },
      "pages.tags": { type: ["array", "null"], maxItems: 4 },
      "pages.gallery": { type: ["array", "null"], items: { type: "string", "x-kestrel-ref": "media" }, maxItems: 6 },
      "pages.picks": { type: ["array", "null"], maxItems: 2 },
    });
  });

  it("states the media type each file of a list of media accepts next to the reference to the media target", () => {
    const listed = { pages: { fieldOverrides: { gallery: { type: "media", options: { multiple: true, accept: "image" } }, tags: { type: "media", options: { multiple: true } } } } };
    const schemas = fieldBoundSchemas(types, listed);
    expect(schemas["pages.gallery"]).toEqual({ type: ["array", "null"], items: { type: "string", "x-kestrel-ref": "media", "x-kestrel-accept": ["image/*"] } });
    expect(schemas["pages.tags"]).toEqual({ type: ["array", "null"], items: { type: "string", "x-kestrel-ref": "media" } });
    expect(mediaListAccept(types, listed)).toEqual({ "pages.gallery": ["image/*"] });
  });

  it("leaves minLength, the fewest entries and every field without a bound out", () => {
    const only = { pages: { fieldOverrides: { title: { options: { minLength: 2 } }, tags: { type: "repeater", options: { min: 3, fields: {} } } } } };
    expect(fieldBoundSchemas(types, only)).toEqual({});
    expect(fieldBoundSchemas(types, undefined)).toEqual({});
  });

  it("ignores a bound that is no whole or finite number, and a list limit below one", () => {
    const odd = { pages: { fieldOverrides: { title: { options: { maxLength: "8" } }, score: { options: { min: Number.NaN, max: Infinity } }, tags: { type: "repeater", options: { max: 0, fields: {} } }, gallery: { type: "media", options: { multiple: true, max: 1.5 } } } } };
    expect(Object.keys(fieldBoundSchemas(types, odd))).toEqual(["pages.gallery"]);
    expect(fieldBoundSchemas(types, odd)["pages.gallery"]).not.toHaveProperty("maxItems");
  });

  it("states a list bound only for a multiple media or choice field", () => {
    const single = { pages: { fieldOverrides: { gallery: { type: "media", options: { max: 6 } }, picks: { type: "choice", options: { max: 2, choices: [] } } } } };
    expect(fieldBoundSchemas(types, single)).toEqual({});
  });

  it("leaves a field of a type the model declares itself to its own schema", () => {
    const declared = { pages: { kind: "multi" as const, fields: { accent: { type: "color" } } } };
    expect(fieldBoundSchemas(declared, { pages: { fieldOverrides: { accent: { options: { maxLength: 4 } } } } })).toEqual({});
  });

  it("takes the bound of a number or text field whose override keeps the type", () => {
    expect(fieldBoundSchemas(types, { pages: { fieldOverrides: { title: { type: "text", options: { maxLength: 5 } } } } })).toEqual({ "pages.title": { type: ["string", "null"], maxLength: 5 } });
  });

  it("states the references, the accepted media types and the required fields of a repeater's rows at any depth, and no bound or value shape", () => {
    const fields = {
      heading: { type: "text", required: true, options: { maxLength: 5 } },
      size: { type: "number", options: { min: 1, max: 3 } },
      picture: { type: "media", options: { accept: "image" } },
      files: { type: "media", options: { multiple: true, max: 2, accept: ["application/pdf"] } },
      topic: { type: "relation", relation: { collection: "topics" } },
      topics: { type: "relation", relation: { collection: "topics", many: true } },
      open: { type: "relation" },
      steps: { type: "repeater", options: { max: 1, fields: { icon: { type: "media", required: true, condition: { field: "kind", is: "photo" } }, kind: { type: "text" } } } },
    };
    expect(fieldBoundSchemas(types, { pages: { fieldOverrides: { tags: { type: "repeater", options: { max: 4, fields } } } } })).toEqual({
      "pages.tags": {
        type: ["array", "null"],
        maxItems: 4,
        items: {
          "x-kestrel-filled": ["heading"],
          properties: {
            picture: { "x-kestrel-ref": "media", "x-kestrel-accept": ["image/*"] },
            files: { items: { "x-kestrel-ref": "media", "x-kestrel-accept": ["application/pdf"] } },
            topic: { "x-kestrel-ref": "topics" },
            topics: { items: { "x-kestrel-ref": "topics" } },
            steps: {
              items: {
                properties: { icon: { "x-kestrel-ref": "media" } },
                allOf: [{ if: { required: ["kind"], properties: { kind: { const: "photo" } } }, then: { "x-kestrel-filled": ["icon"] } }],
              },
            },
          },
        },
      },
    });
  });

  it("states the references a declared field type marks in a row, and refuses no value of it", () => {
    const card = { type: "object", properties: { cover: { type: "string", "x-kestrel-ref": "media" } }, additionalProperties: false };
    const declared = { card: { storage: "json" as const, schema: card, empty: {} }, color: { storage: "text" as const, schema: { type: "string", pattern: "^#" }, empty: "" } };
    const shown = { pages: { fieldOverrides: { tags: { type: "repeater", options: { fields: { card: { type: "card" }, tone: { type: "color" } } } } } } };
    expect(fieldBoundSchemas(types, shown, declared)).toEqual({ "pages.tags": { items: { properties: { card: { anyOf: [card, {}] } } } } });
    expect(fieldBoundSchemas(types, shown)).toEqual({});
  });

  it("leaves an entry of a row's fields that is no field, and an accept that is no media type list, out", () => {
    const shown = { pages: { fieldOverrides: { tags: { type: "repeater", options: { fields: { broken: null, text: "text", picture: { type: "media", options: { accept: [3] } } } } } } } };
    expect(fieldBoundSchemas(types, shown)).toEqual({ "pages.tags": { items: { properties: { picture: { "x-kestrel-ref": "media" } } } } });
  });

  it("refuses a required row field whose condition the schema cannot state, naming the field and the row", () => {
    const row = { rows: { type: "repeater", options: { fields: { price: { type: "text", required: true, condition: { field: "kind", op: { gt: "m" } } } } } } };
    expect(() => fieldBoundSchemas(types, { pages: { fieldOverrides: { tags: { type: "repeater", options: { fields: row } } } } })).toThrow(
      'pages.tags, field "rows": the required field "price" cannot be checked by the server, because its condition compares "kind" with gt to a string, which JSON Schema cannot order. Use a condition the schema can state, or make the field optional.',
    );
  });

  it("keeps the shipped schema of the navigation and the redirects", () => {
    const shipped = { settings: { kind: "single" as const, fields: { navigation: { type: "json" } } }, redirects: { kind: "single" as const, fields: { rules: { type: "json" } } } };
    const rows = { type: "repeater", options: { max: 3, fields: { page: { type: "relation", required: true, relation: { collection: "pages" } } } } };
    expect(fieldBoundSchemas(shipped, { settings: { fieldOverrides: { navigation: rows } }, redirects: { fieldOverrides: { rules: rows } } })).toEqual({
      "settings.navigation": { type: ["array", "null"], maxItems: 3 },
      "redirects.rules": { type: ["array", "null"], maxItems: 3 },
    });
  });

  it("is part of the schemas the preset serves, next to the ones it derives otherwise", () => {
    const schemas = presetSchemas({ features: [], collections: types, collectionsUi: ui });
    expect(schemas["pages.title"]).toEqual({ type: ["string", "null"], maxLength: 80 });
    expect(schemas["pages.tags"]).toEqual({ type: ["array", "null"], maxItems: 4 });
    expect(schemas["pages.body"]).toBeDefined();
  });
});

describe("referenceAccept", () => {
  it("derives image/* for a media ref without an accept, the list for a list and nothing for any or a single string other than image", () => {
    expect(referenceAccept(types, ui)).toEqual({ "pages.cover": ["video/*", "image/png"], "pages.logo": ["image/*"] });
  });

  it("takes accept: image as image/*", () => {
    expect(referenceAccept(types, { pages: { fieldOverrides: { cover: { options: { accept: "image" } } } } })["pages.cover"]).toEqual(["image/*"]);
  });

  it("names no field that is not a ref to media", () => {
    expect(Object.keys(referenceAccept(types, undefined)).sort()).toEqual(["pages.banner", "pages.clip", "pages.cover", "pages.logo"]);
  });

  it("is what the preset module list hands references-default, and the hand-written export gives the same list", () => {
    expect(presetReferenceAccept({ collections: types, collectionsUi: ui })).toEqual(referenceAccept(types, ui));
    expect(presetReferenceAccept({ collectionsUi: ui })).toEqual({});
  });
});

describe("bound helpers", () => {
  it("take only the numbers a bound can be", () => {
    expect([itemBound(3), itemBound(0), itemBound(1.5), itemBound("3")]).toEqual([3, undefined, undefined, undefined]);
    expect([lengthBound(0), lengthBound(-1), lengthBound(2.5)]).toEqual([0, undefined, undefined]);
    expect([valueBound(-4.5), valueBound(Number.NaN), valueBound(Infinity), valueBound("1")]).toEqual([-4.5, undefined, undefined, undefined]);
  });
});

const uiOf = (value: Record<string, unknown>) => boundaryCast<PresetOptions["collectionsUi"]>(value, "host");

describe("the preset checks the bounds of the fields it derives", () => {
  const base = (modules: PresetOptions["modules"], extra: Partial<PresetOptions> = {}): PresetOptions => ({
    modules,
    features: [],
    unlimitedLogin: true,
    collections: { pages: { kind: "multi", fields: { slug: { type: "slug" }, title: { type: "text" }, status: { type: "enum", options: ["draft", "finished", "published"] }, body: { type: "json" } } } },
    collectionsUi: uiOf({ pages: { fieldOverrides: { title: { options: { maxLength: 8 } } } } }),
    ...extra,
  });
  const authz = { use: "@michaelthielemann/kestrel-authz-roles", config: { roles: { admin: ["*"] }, anonymous: [] } };
  const validate = (schemas: Record<string, unknown>) => ({ use: "@michaelthielemann/kestrel-validate-jsonschema", config: { schemas } });

  it("runs validate.check for a bounded field in the pipelines that save the collection", () => {
    const { preset } = checkPreset(base([authz, validate({ "pages.title": { type: ["string", "null"], maxLength: 8 }, "pages.body": "x", "settings.navigation": "y" })]));
    const steps = (name: string): string[] => preset.pipelines.find((pipeline) => pipeline.name === name)?.steps.flatMap((step) => (typeof step === "string" ? [step] : step.atomic)) ?? [];
    expect(steps("createPage")).toContain("validate.check:pages.title");
    expect(steps("updatePage")).toContain("validate.check:pages.title");
  });

  it("runs the same check in the pipeline that restores a revision", () => {
    const { preset } = checkPreset(base([authz, validate({ "pages.title": { type: ["string", "null"], maxLength: 8 } }), { use: "@michaelthielemann/kestrel-revisions-default", config: {} }], { features: ["revisions"] }));
    const restore = preset.pipelines.find((pipeline) => pipeline.name === "restorePageRevision")?.steps.flatMap((step) => (typeof step === "string" ? [step] : step.atomic)) ?? [];
    expect(restore).toContain("validate.check:pages.title");
  });

  it("reports a validate-jsonschema entry that has no schema for the field", () => {
    const { problems } = checkPreset(base([authz, validate({ "pages.body": "x" })]));
    expect(problems.map((problem) => problem.code)).toContain("preset/field-bounds-schema");
    expect(problems.find((problem) => problem.code === "preset/field-bounds-schema")?.message).toContain('"pages.title"');
  });

  it("warns about an inline schema that is not the derived one, and accepts the derived one", () => {
    const other = checkPreset(base([authz, validate({ "pages.title": { type: "string" } })]));
    expect(other.warnings.map((warning) => warning.code)).toContain("preset/field-bounds-schema");
    expect(other.problems.map((problem) => problem.code)).not.toContain("preset/field-bounds-schema");
    const same = checkPreset(base([authz, validate({ "pages.title": { type: ["string", "null"], maxLength: 8 } })]));
    expect([...same.problems, ...same.warnings].map((entry) => entry.code)).not.toContain("preset/field-bounds-schema");
  });

  it("warns about a references-default entry that lists other media types than the preset derives", () => {
    const withMedia = base([authz, validate({}), { use: "@michaelthielemann/kestrel-references-default", config: { targets: { pages: { content: "pages" }, media: { media: true } }, reportVerb: "manage" } }], {
      features: ["references"],
      collections: { pages: { kind: "multi", fields: { slug: { type: "slug" }, title: { type: "text" }, status: { type: "enum", options: ["draft", "finished", "published"] }, body: { type: "json" }, cover: { type: "ref", to: "media" } } } },
      collectionsUi: uiOf({ pages: {} }),
    });
    expect(checkPreset(withMedia).warnings.map((warning) => warning.code)).toContain("preset/references-needs-accept");
    const listed = { ...withMedia, modules: withMedia.modules.map((entry) => (entry.use.endsWith("references-default") ? { ...entry, config: { targets: { pages: { content: "pages" }, media: { media: true } }, reportVerb: "manage", accept: { "pages.cover": ["image/*"] } } } : entry)) };
    expect(checkPreset(listed).warnings.map((warning) => warning.code)).not.toContain("preset/references-needs-accept");
  });
});
