import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { customFieldTypes } from "../field-types";
import type { FieldTypes } from "../field-types";
import type { CollectionModel } from "./collections";
import { bodySchemaSource } from "./hidden-blocks";
import { schemasOf } from "./reference-schemas";

const VALIDATE_JSONSCHEMA_MODULE = "@michaelthielemann/kestrel-validate-jsonschema";
const BODY_FIELD = "body";

function loaded(schema: unknown): unknown {
  if (typeof schema !== "string") return schema;
  try {
    const parsed: unknown = JSON.parse(readFileSync(resolve(process.env.KESTREL_APP_ROOT ?? process.cwd(), schema), "utf8"));
    return parsed;
  } catch {
    return undefined;
  }
}

function uses(schema: unknown, keyword: string): boolean {
  if (Array.isArray(schema)) return schema.some((item) => uses(item, keyword));
  if (typeof schema !== "object" || schema === null) return false;
  return Object.entries(schema).some(([key, value]) => (key === keyword && Array.isArray(value) && value.length > 0) || (key !== "if" && key !== "not" && uses(value, keyword)));
}

/**
 * The fields, as `<collection>.<field>`, that a `kestrel-validate-jsonschema` entry of `modules` checks with a schema
 * written by hand (a collection's own body schema, or the schema of a declared field type) which names `required` and
 * no `x-kestrel-filled`: nothing inside them is held back from going live.
 */
export function requiredNotJudged(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, CollectionModel>,
  fieldTypes: FieldTypes,
): string[] {
  const declared = Object.entries(customFieldTypes(collections, fieldTypes))
    .flatMap(([collection, fields]) => Object.entries(fields).filter(([, type]) => Object.hasOwn(fieldTypes, type)).map(([field]) => `${collection}.${field}`));
  const ownBodies = Object.entries(collections).filter(([name, model]) => bodySchemaSource(name, model) === "own").map(([name]) => `${name}.${BODY_FIELD}`);
  const handWritten = new Set([...declared, ...ownBodies]);
  const configured = modules
    .filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE)
    .flatMap((entry) => Object.entries(schemasOf(effectiveModuleConfig(entry)) ?? {}));
  return configured.flatMap(([key, value]) => {
    if (!handWritten.has(key)) return [];
    const schema = loaded(value);
    return uses(schema, "required") && !JSON.stringify(schema).includes('"x-kestrel-filled":') ? [key] : [];
  });
}
