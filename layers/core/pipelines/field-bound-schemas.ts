import { isDeepStrictEqual } from "node:util";
import { effectiveModuleConfig } from "@michaelthielemann/kestrel";
import { fieldBoundSchemas, hasShippedSchema, referenceAccept } from "../field-bounds";
import type { FieldTypes, FieldTypesModel } from "../field-types";
import { REFERENCES_MODULE, schemasOf } from "./reference-schemas";

const VALIDATE_JSONSCHEMA_MODULE = "@michaelthielemann/kestrel-validate-jsonschema";

/** What a hand-written `kestrel-validate-jsonschema` entry holds for the fields the preset derives a schema for with `fieldBoundSchemas()`. */
export interface FieldBoundSchemaMismatches {
  /** The fields, as `<collection>.<field>`, whose schema the entry lacks, so a pipeline's `validate.check` step fails the boot. */
  missing: string[];
  /** The fields whose inline schema is not the derived one. A schema given as a file path is not compared, nor one the server adds the bounds to (`settings.navigation`, `redirects.rules`). */
  different: string[];
}

/** The collection fields whose schema in `modules` is missing or differs from the one the preset derives from the model and `collectionsUi`. */
export function fieldBoundSchemaMismatches(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes?: FieldTypes,
): FieldBoundSchemaMismatches {
  const expected = fieldBoundSchemas(collections, collectionsUi, fieldTypes);
  const configured = modules.filter((entry) => entry.use === VALIDATE_JSONSCHEMA_MODULE).map((entry) => schemasOf(effectiveModuleConfig(entry)) ?? {});
  const missing: string[] = [];
  const different: string[] = [];
  for (const [key, schema] of Object.entries(expected)) {
    for (const schemas of configured) {
      const own = schemas[key];
      if (own === undefined) missing.push(key);
      else if (typeof own !== "string" && !hasShippedSchema(key) && !isDeepStrictEqual(own, schema)) different.push(key);
    }
  }
  return { missing: [...new Set(missing)], different: [...new Set(different)] };
}

/** The fields, as `<collection>.<field>`, whose media types the preset derives for the server but a `kestrel-references-default` entry of `modules` lists differently or not at all. */
export function referenceAcceptMismatches(
  modules: readonly { use: string; config?: unknown }[],
  collections: Record<string, FieldTypesModel>,
  collectionsUi: Record<string, unknown> | undefined,
): string[] {
  const expected = referenceAccept(collections, collectionsUi);
  const configured = modules.filter((entry) => entry.use === REFERENCES_MODULE).map((entry) => acceptOf(effectiveModuleConfig(entry)));
  const stale = new Set<string>();
  for (const [key, patterns] of Object.entries(expected)) {
    for (const accept of configured) if (!isDeepStrictEqual(accept[key], patterns)) stale.add(key);
  }
  return [...stale];
}

function acceptOf(config: unknown): Record<string, unknown> {
  const accept: unknown = typeof config === "object" && config !== null ? Reflect.get(config, "accept") : undefined;
  return typeof accept === "object" && accept !== null ? { ...accept } : {};
}
