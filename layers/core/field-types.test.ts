import { describe, expect, it } from "vitest";
import { boundaryCast } from "#kestrel/cast";
import { createValidator } from "@michaelthielemann/kestrel-validate-jsonschema/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { blockSchema } from "./block-schema";
import { BUILTIN_FIELD_TYPE_NAMES, BUILTIN_FIELD_TYPES, customFieldTypes, defineFieldTypes, fieldTypeSchemas, resolveStorageTypes, siteZoneBlockFields, siteZoneCollectionFields, stampBlockFieldTypes } from "./field-types";
import type { FieldTypes } from "./field-types";
import type { SerializedBlock } from "./app/types/kestrel";

const color: FieldTypes = { color: { storage: "text", schema: { type: "string", pattern: "^#[0-9a-f]{6}$" }, empty: "#000000" } };

const model = {
  pages: { kind: "multi" as const, fields: { title: { type: "text" }, accent: { type: "color", localized: true }, body: "json" } },
  settings: { kind: "single" as const, fields: { brand: { type: "color" } } },
};

describe("defineFieldTypes", () => {
  it("returns the map it was given", () => {
    expect(defineFieldTypes(color)).toBe(color);
  });

  it.each(["Color", "my-color", "1color", "my_color"])("rejects the name %s", (name) => {
    expect(() => defineFieldTypes({ [name]: { storage: "text", schema: {} } })).toThrow(`field-types: "${name}" must match`);
  });

  it.each(["text", "json", "ref", "choice", "datetime", "dateRange", "repeater"])("rejects the built-in name %s", (name) => {
    expect(() => defineFieldTypes({ [name]: { storage: "text", schema: {} } })).toThrow(`field-types: "${name}" is a built-in field type`);
  });

  it("rejects a storage type content-default does not have", () => {
    const declared = boundaryCast<FieldTypes>({ color: { storage: "datetime", schema: {} } }, "json");
    expect(() => defineFieldTypes(declared)).toThrow('field-types: "color" has storage "datetime"');
  });

  it("rejects a schema that is not an object", () => {
    const declared = boundaryCast<FieldTypes>({ color: { storage: "text", schema: [] } }, "json");
    expect(() => defineFieldTypes(declared)).toThrow('field-types: "color" needs a JSON-schema fragment object');
  });
});

describe("customFieldTypes", () => {
  it("names every collection field of a declared type, including the localized one", () => {
    expect(customFieldTypes(model, color)).toEqual({ pages: { accent: "color" }, settings: { brand: "color" } });
  });

  it("is empty without declared types", () => {
    expect(customFieldTypes(model, {})).toEqual({});
  });
});

describe("resolveStorageTypes", () => {
  it("replaces the declared type by its storage type and keeps the other keys", () => {
    const resolved = resolveStorageTypes(model, color, "presetModuleConfig");
    expect(resolved.pages?.fields.accent).toEqual({ type: "text", localized: true });
    expect(resolved.pages?.fields.title).toEqual({ type: "text" });
    expect(resolved.pages?.fields.body).toBe("json");
  });

  it("throws naming collection and field for a type nobody declared", () => {
    expect(() => resolveStorageTypes(model, {}, "presetModuleConfig")).toThrow(
      'presetModuleConfig: collection field "pages.accent" has unknown field type "color"',
    );
  });
});

describe("fieldTypeSchemas", () => {
  it("emits one inline fragment per collection field of a declared type", () => {
    expect(fieldTypeSchemas(model, color)).toEqual({
      "pages.accent": { type: "string", pattern: "^#[0-9a-f]{6}$" },
      "settings.brand": { type: "string", pattern: "^#[0-9a-f]{6}$" },
    });
  });
});

describe("stampBlockFieldTypes", () => {
  const blocks: SerializedBlock[] = [
    {
      name: "hero",
      fields: {
        heading: { type: "text", required: true, unique: false },
        accent: { type: "color", required: false, unique: false },
        rows: {
          type: "repeater",
          required: false,
          unique: false,
          options: { fields: { tint: { type: "color", required: false, unique: false } } },
        },
      },
    },
  ];

  it("records the storage type's admin component for a declared type, nested rows included", () => {
    const [block] = stampBlockFieldTypes(blocks, color);
    expect(block?.fields.accent?.storageType).toBe("text");
    expect(block?.fields.heading?.storageType).toBeUndefined();
    const nested = block?.fields.rows?.options?.fields;
    expect(nested).toEqual({ tint: { type: "color", required: false, unique: false, storageType: "text" } });
  });
});

describe("fields that read and write in the site time zone", () => {
  const field = (type: string, options?: Record<string, unknown>) => ({ type, required: false, unique: false, ...(options === undefined ? {} : { options }) });
  const day: FieldTypes = { day: { storage: "date", schema: { type: "number" }, empty: null } };

  it("names the date fields of a collection, a declared type stored as a date among them, but no range of times", () => {
    const types = {
      events: {
        kind: "multi" as const,
        fields: { title: "text", starts: "date", day: "day", period: "dateRange", days: "dateRange", hours: "dateRange", rows: "json", notes: "json" },
      },
    };
    const collectionsUi = {
      events: {
        fieldOverrides: {
          days: { options: { mode: "date" } },
          hours: { options: { mode: "time" } },
          rows: { type: "repeater", options: { fields: { at: field("datetime") } } },
          notes: { type: "repeater", options: { fields: { opens: field("dateRange", { mode: "time" }) } } },
        },
      },
    };
    expect(siteZoneCollectionFields(types, day, collectionsUi)).toEqual(["events.starts", "events.day", "events.period", "events.days", "events.rows"]);
  });

  it("names the date fields of a block, of any precision and inside rows, but no range of times", () => {
    const blocks: SerializedBlock[] = [
      {
        name: "event",
        label: "Event",
        fields: {
          heading: field("text"),
          at: field("datetime", { precision: "time" }),
          day: field("day"),
          period: field("dateRange"),
          hours: field("dateRange", { mode: "time" }),
          rows: field("repeater", { fields: { on: field("datetime", { precision: "date" }) } }),
        },
      },
      { name: "hero", label: "Hero", fields: { heading: field("text") } },
    ];
    expect(siteZoneBlockFields(stampBlockFieldTypes(blocks, day))).toEqual(["event.at", "event.day", "event.period", "event.rows"]);
  });
});

describe("blockSchema with declared field types", () => {
  const blocks: SerializedBlock[] = [
    { name: "hero", fields: { accent: { type: "color", required: false, unique: false } } },
    { name: "badge", fields: { accent: { type: "color", required: true, unique: false } } },
  ];

  it("uses the declared fragment instead of the open default branch", () => {
    const schema = blockSchema(blocks, color);
    const defs = boundaryCast<Record<string, { properties: { props: { properties: Record<string, unknown> } } }>>(schema.$defs, "json");
    expect(defs.hero?.properties.props.properties.accent).toEqual({
      anyOf: [{ type: "string", pattern: "^#[0-9a-f]{6}$" }, { type: "null" }],
    });
    expect(defs.badge?.properties.props.properties.accent).toEqual({ type: "string", pattern: "^#[0-9a-f]{6}$" });
  });

  it("stays open when the type is not declared", () => {
    const schema = blockSchema(blocks);
    const defs = boundaryCast<Record<string, { properties: { props: { properties: Record<string, unknown> } } }>>(schema.$defs, "json");
    expect(defs.hero?.properties.props.properties.accent).toEqual({});
  });
});

describe("the built-in dateRange type", () => {
  it("is the one built-in type, with a definition, and defineFieldTypes() refuses its name", () => {
    expect([...BUILTIN_FIELD_TYPE_NAMES]).toEqual(Object.keys(BUILTIN_FIELD_TYPES));
    for (const name of BUILTIN_FIELD_TYPE_NAMES) expect(() => defineFieldTypes({ [name]: { storage: "json", schema: {} } })).toThrow("is a built-in field type");
  });

  const events = {
    events: { kind: "multi" as const, fields: { title: { type: "text" }, period: { type: "dateRange" }, run: { type: "dateRange", required: true } } },
  };

  it("is stored as json without a declaration and keeps its name for the admin", () => {
    const resolved = resolveStorageTypes(events, {}, "presetModuleConfig");
    expect(resolved.events?.fields.period).toEqual({ type: "json" });
    expect(resolved.events?.fields.run).toEqual({ type: "json", required: true });
    expect(customFieldTypes(events, {})).toEqual({ events: { period: "dateRange", run: "dateRange" } });
  });

  async function check(target: string, value: unknown): Promise<boolean> {
    const validator = await createValidator({ schemas: fieldTypeSchemas(events, {}), maxDepth: 8, maxNodes: 100 }, process.cwd(), silentLogger);
    try {
      return validator.check(target, value).ok;
    } finally {
      validator.close();
    }
  }

  it("accepts open ends on an optional field and refuses another shape", async () => {
    expect(await check("events.period", { from: 1_000, to: null })).toBe(true);
    expect(await check("events.period", { from: null, to: null })).toBe(true);
    expect(await check("events.period", { from: 1_000 })).toBe(false);
    expect(await check("events.period", { from: "2026-11-24", to: null })).toBe(false);
    expect(await check("events.period", { from: 1_000, to: 2_000, label: "x" })).toBe(false);
  });

  it("asks a required field for both ends", async () => {
    expect(await check("events.run", { from: 1_000, to: 2_000 })).toBe(true);
    expect(await check("events.run", { from: 1_000, to: null })).toBe(false);
    expect(await check("events.run", { from: null, to: null })).toBe(false);
  });

  it("takes times of day in mode time, from the field's override in collectionsUi", async () => {
    const ui = { events: { fieldOverrides: { period: { options: { mode: "time" } } } } };
    const validator = await createValidator({ schemas: fieldTypeSchemas(events, {}, ui), maxDepth: 8, maxNodes: 100 }, process.cwd(), silentLogger);
    try {
      expect(validator.check("events.period", { from: "09:00", to: "17:30" }).ok).toBe(true);
      expect(validator.check("events.period", { from: "09:00", to: null }).ok).toBe(true);
      expect(validator.check("events.period", { from: "9:00", to: null }).ok).toBe(false);
      expect(validator.check("events.period", { from: "24:00", to: null }).ok).toBe(false);
      expect(validator.check("events.period", { from: 1_000, to: null }).ok).toBe(false);
      expect(validator.check("events.run", { from: 1_000, to: 2_000 }).ok).toBe(true);
    } finally {
      validator.close();
    }
  });

  it("gives a block prop in mode time the schema of times of day", () => {
    const blocks: SerializedBlock[] = [{ name: "hours", fields: { open: { type: "dateRange", required: true, unique: false, options: { mode: "time" } } } }];
    const props = boundaryCast<{ properties: Record<string, unknown> }>(boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), "json").$defs.hours?.properties.props, "json");
    expect(props.properties.open).toEqual(fieldTypeSchemas({ x: { kind: "multi", fields: { open: { type: "dateRange", required: true } } } }, {}, { x: { fieldOverrides: { open: { options: { mode: "time" } } } } })["x.open"]);
  });

  it("asks a required block prop with a condition for both ends only while its condition shows it", async () => {
    const blocks: SerializedBlock[] = [{
      name: "event",
      fields: {
        dated: { type: "boolean", required: false, unique: false },
        period: { type: "dateRange", required: true, unique: false, condition: { field: "dated", op: { eq: true } } },
      },
    }];
    const props = boundaryCast<Record<string, unknown>>(boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), "json").$defs.event?.properties.props, "json");
    const validator = await createValidator({ schemas: { "event.props": props }, maxDepth: 8, maxNodes: 100 }, process.cwd(), silentLogger);
    try {
      expect(validator.check("event.props", { dated: true, period: { from: 1_000, to: 2_000 } }).ok).toBe(true);
      expect(validator.check("event.props", { dated: true, period: { from: null, to: null } }).ok).toBe(false);
      expect(validator.check("event.props", { dated: true, period: { from: 1_000, to: null } }).ok).toBe(false);
      expect(validator.check("event.props", { dated: true }).ok).toBe(false);
      expect(validator.check("event.props", { dated: false, period: { from: null, to: null } }).ok).toBe(true);
      expect(validator.check("event.props", { dated: false }).ok).toBe(true);
    } finally {
      validator.close();
    }
  });

  it("validates a block prop with the same shape", () => {
    const blocks: SerializedBlock[] = [{ name: "event", fields: { period: { type: "dateRange", required: false, unique: false }, run: { type: "dateRange", required: true, unique: false } } }];
    const props = boundaryCast<{ properties: Record<string, unknown> }>(boundaryCast<{ $defs: Record<string, { properties: { props: unknown } }> }>(blockSchema(blocks), "json").$defs.event?.properties.props, "json");
    expect(props.properties.period).toEqual({ anyOf: [fieldTypeSchemas(events, {})["events.period"], { type: "null" }] });
    expect(props.properties.run).toEqual(fieldTypeSchemas(events, {})["events.run"]);
  });
});
