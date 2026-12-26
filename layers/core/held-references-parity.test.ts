import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContentDefault } from "@michaelthielemann/kestrel-content-default/impl";
import { createPersistenceSqlite } from "@michaelthielemann/kestrel-persistence-sqlite/impl";
import { createReferencesDefault, REF_KEYWORD } from "@michaelthielemann/kestrel-references-default/impl";
import { silentLogger } from "@michaelthielemann/kestrel/logger";
import { random } from "./__fixtures__/random";
import type { SerializedBlock, SerializedField } from "./app/types/kestrel";
import { blockSchema } from "./block-schema";
import { fieldBoundSchemas, referenceFields } from "./field-bounds";
import type { FieldTypes, FieldTypesModel } from "./field-types";
import { blockReferences, heldReferences } from "./held-references";

type Next = (n: number) => number;

const field = (type: string, extra: Partial<SerializedField> = {}): SerializedField => ({ type, required: false, unique: false, ...extra });
const files = field("media", { options: { multiple: true } });
const offices = field("relation", { relation: { collection: "offices", many: true } });

const fieldTypes: FieldTypes = {
  card: {
    storage: "json",
    schema: {
      type: "object",
      properties: {
        picture: { type: "string", [REF_KEYWORD]: "media" },
        note: { type: "string" },
        offices: { type: "array", items: { type: "string", [REF_KEYWORD]: "offices" } },
        either: { oneOf: [{ type: "object", properties: { type: { const: "file" }, id: { [REF_KEYWORD]: "media" } } }, { type: "object", properties: { type: { const: "text" }, id: { type: "string" } } }] },
      },
      additionalProperties: { allOf: [{ [REF_KEYWORD]: "offices" }] },
    },
  },
  plain: { storage: "json", schema: { type: "object", properties: { picture: { type: "string" } } } },
};

const cells: Record<string, SerializedField> = {
  heading: field("text"),
  picture: { ...field("media"), condition: { field: "heading", is: "x" } },
  files,
  office: field("relation", { relation: { collection: "offices", many: false } }),
  offices,
  card: field("card"),
  plain: field("plain"),
};
const steps = field("repeater", { options: { fields: { ...cells, inner: field("repeater", { options: { fields: { picture: field("media"), offices } } }) } } });
const rows: Record<string, SerializedField> = { ...cells, steps };

const blocks: SerializedBlock[] = [
  { name: "panel", fields: rows, slots: ["main", "aside"] },
  { name: "strip", fields: { files, rows: steps } },
];
const model: Record<string, FieldTypesModel> = { exhibits: { kind: "multi", fields: { cover: { type: "ref", to: "media" }, office: { type: "ref", to: "offices" }, panels: "json", gallery: "json", card: "card", body: "json" } } };
const collectionsUi = { exhibits: { fieldOverrides: { panels: { type: "repeater", options: { fields: rows } }, gallery: { type: "media", options: { multiple: true } } } } };

let refs: ReturnType<typeof createReferencesDefault>;
let db: ReturnType<typeof createPersistenceSqlite>;

beforeAll(async () => {
  db = createPersistenceSqlite({ file: ":memory:" }, { logger: silentLogger });
  const content = await createContentDefault({
    types: {
      exhibits: { kind: "multi", fields: { cover: { type: "ref", to: "media" }, office: { type: "ref", to: "offices" }, panels: "json", gallery: "json", card: "json", body: "json" } },
      offices: { kind: "multi", fields: { name: "text" } },
    },
  }, db);
  const schemas = { ...fieldBoundSchemas(model, collectionsUi, fieldTypes), "exhibits.card": fieldTypes.card!.schema, "exhibits.body": blockSchema(blocks, fieldTypes) };
  refs = createReferencesDefault({ targets: { media: { collection: "media_items" }, offices: { content: "offices" } }, schemas: Object.fromEntries(Object.entries(schemas).map(([key, schema]) => [key, { schema }])) }, content, db);
});

afterAll(() => db.close());

const pick = <T>(next: Next, ...values: T[]): T => values[next(values.length)]!;
const one = (next: Next) => pick(next, "a", "b", "c", "d", "e", "f", "", null);
const more = (next: Next) => pick(next, null, [], Array.from({ length: next(4) }, () => one(next)));
const id = (next: Next) => (next(12) === 0 ? more(next) : one(next));
const ids = (next: Next) => (next(12) === 0 ? one(next) : more(next));
const some = (next: Next, values: Record<string, unknown>) => Object.fromEntries(Object.entries(values).filter(() => next(4) !== 0));
const list = (next: Next, entry: () => unknown) => pick(next, null, Array.from({ length: next(4) }, () => (next(8) === 0 ? pick<unknown>(next, null, "a", 7) : entry())));

const card = (next: Next) => some(next, { picture: id(next), note: id(next), offices: ids(next), either: { type: pick(next, "file", "text", "gone"), id: id(next) }, other: id(next) });

function row(next: Next, depth: number): Record<string, unknown> {
  return some(next, {
    heading: pick(next, "x", "", "a"), picture: id(next), files: ids(next), office: id(next), offices: ids(next), card: card(next), plain: { picture: id(next) }, gone: id(next),
    ...(depth === 0 ? { steps: list(next, () => row(next, 1)) } : { inner: list(next, () => some(next, { picture: id(next), offices: ids(next) })) }),
  });
}

function nodes(next: Next, depth: number): unknown {
  return list(next, () => {
    const type = pick(next, "panel", "strip", "gone");
    return {
      type,
      props: type === "strip" ? some(next, { files: ids(next), rows: list(next, () => row(next, 1)) }) : row(next, 0),
      ...(type === "panel" && depth < 2 ? { slots: { main: nodes(next, depth + 1), aside: nodes(next, depth + 1) } } : {}),
    };
  });
}

function editor(document: Record<string, unknown>): string[] {
  const { body, ...values } = document;
  const fields = Object.fromEntries(Object.entries(referenceFields(model, collectionsUi, fieldTypes)).map(([key, found]) => [key.slice("exhibits.".length), found.field]));
  const held = [...heldReferences(fields, values, fieldTypes), ...blockReferences(new Map(blocks.map((block) => [block.name, block])), body, fieldTypes, ["body"])];
  return [...new Set(held.map(({ path, target, id: found }) => `${path[0]} ${target} ${found}`))].sort();
}

async function server(document: Record<string, unknown>): Promise<string[]> {
  const answer = await refs.remap("exhibits", document, {});
  if (!answer.ok) throw new Error(answer.error.message);
  return answer.value.found.map(({ field: name, target, id: found }) => `${name} ${target} ${found}`).sort();
}

describe("the editor and the reference index find the same files and entries", () => {
  it("in random documents", async () => {
    let found = 0;
    for (let seed = 1; seed <= 500; seed += 1) {
      const next = random(seed);
      const document = { cover: one(next), office: one(next), panels: list(next, () => row(next, 0)), gallery: ids(next), card: card(next), body: nodes(next, 0) };
      const expected = await server(document);
      expect(editor(document), `seed ${seed}: ${JSON.stringify(document)}`).toEqual(expected);
      found += expected.length;
    }
    expect(found).toBeGreaterThan(3000);
  });
});
