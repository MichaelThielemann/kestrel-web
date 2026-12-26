import { schemaWalk } from "@michaelthielemann/kestrel-contracts/helpers/schema-walk";
import { boundaryCast } from "../app/utils/cast";
import { matchesPattern } from "../schema-pattern";

type Schema = Record<string, unknown>;
type Pick = (n: number) => number;

/** A copy of the block schema under a name and with a title of its own. */
export const copyOf = (generated: Schema): Schema => ({ ...structuredClone(generated), $id: "own.body", title: "Own body" });

/** The texts in `value` that `schema` marks as the id of a file or an entry. */
export function idsIn(schema: Schema, value: unknown): string[] {
  const ids: string[] = [];
  schemaWalk(schema, matchesPattern).mapStrings(value, (text, judges) => {
    if (judges.flat().some((node) => "x-kestrel-ref" in node)) ids.push(text);
    return text;
  }, true);
  return ids;
}

/** One of `all`, as `pick` answers. */
export const oneOf = <T>(pick: Pick, all: readonly [T, ...T[]]): T => all[pick(all.length)] ?? all[0];

/** A schema for a place in a block, as a project may write one: from none at all to one with a condition. */
export function placeSchema(pick: Pick, depth = 3): Schema {
  const inner = (): Schema => (depth === 0 ? {} : placeSchema(pick, depth - 1));
  return oneOf<() => Schema>(pick, [
    () => ({}),
    () => ({ type: "string" }),
    () => ({ type: ["string", "null"] }),
    () => ({ format: "html" }),
    () => ({ type: "string", pattern: "^<p>" }),
    () => ({ type: "string", "x-kestrel-ref": "media" }),
    () => ({ type: "array", items: inner() }),
    () => ({ type: "object", properties: { text: inner(), url: inner() }, ...(pick(2) === 0 ? { additionalProperties: false } : {}) }),
    () => ({ anyOf: [inner(), inner()] }),
    () => ({ oneOf: [inner(), inner()] }),
    () => ({ if: inner(), then: inner() }),
    () => ({ not: { const: "/tide" } }),
  ])();
}

const PLACES = ["text", "target", "cover", "rows", "note", "cell"];

function changedCopy(pick: Pick, generated: Schema): Schema {
  const copy = copyOf(generated);
  const { panel } = boundaryCast<{ panel: { properties: { props: { properties: Schema } }; additionalProperties?: unknown } }>(copy.$defs, "json");
  if (pick(2) === 0) panel.properties.props.properties.text = placeSchema(pick);
  if (pick(2) === 0) delete panel.additionalProperties;
  if (pick(3) === 0) panel.properties.props.properties.note = placeSchema(pick);
  return copy;
}

const REFERENCES: readonly (readonly [toEntry: Schema, root: Schema, entry: Schema])[] = [
  [{ $ref: "#/$defs/entry" }, {}, {}],
  [{ $ref: "own.body#/$defs/entry" }, { $id: "own.body" }, {}],
  [{ $ref: "entry" }, {}, { $id: "entry" }],
  [{ $ref: "#entry" }, {}, { $anchor: "entry" }],
];

/** A schema a project may bring for the body of a collection: a copy of `generated` it changed, or one it wrote for some of the blocks, which refer to their part by a pointer, by a name or by an anchor. */
export function ownBodySchema(pick: Pick, generated: Schema): Schema {
  if (pick(5) === 0) return changedCopy(pick, generated);
  const [toEntry, root, part] = REFERENCES[pick(REFERENCES.length)] ?? [{}, {}, {}];
  const props = (): Schema => ({
    type: "object",
    properties: Object.fromEntries(PLACES.filter(() => pick(3) > 0).map((name) => [name, placeSchema(pick)])),
    ...(pick(2) === 0 ? { additionalProperties: pick(2) === 0 ? false : placeSchema(pick) } : {}),
  });
  const block = (type: Schema): Schema => ({
    type: "object",
    properties: { type, props: props(), ...(pick(2) === 0 ? { slots: { type: "object", additionalProperties: { type: "array", items: toEntry } } } : {}) },
    ...(pick(2) === 0 ? { additionalProperties: false } : {}),
    ...(pick(2) === 0 ? { required: ["type"] } : {}),
  });
  const union = oneOf(pick, ["oneOf", "anyOf"]);
  const entry = pick(2) === 0 ? block({ type: "string" }) : { [union]: [block({ const: "panel" }), block({ const: "own" }), ...(pick(2) === 0 ? [block({ enum: ["columns", "tagged", "heading"] })] : [])] };
  return { ...root, ...(pick(4) === 0 ? {} : { type: "array" }), items: toEntry, $defs: { entry: { ...part, ...entry } }, ...(pick(6) === 0 ? { unevaluatedItems: false } : {}) };
}
