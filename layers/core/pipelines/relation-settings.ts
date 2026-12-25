import { storageTypeOf, STORAGE_FIELD_TYPES } from "../field-types";
import type { FieldTypes } from "../field-types";
import { isRecord } from "./module-config";
import type { PresetProblem } from "./checkPreset";

function problemOf(where: string, model: unknown, override: Record<string, unknown>, fieldTypes: FieldTypes): PresetProblem | undefined {
  const storage = storageTypeOf(model, fieldTypes);
  if (storage === undefined || !(STORAGE_FIELD_TYPES as readonly string[]).includes(storage)) return undefined;
  const media = storage === "ref" && isRecord(model) && model.to === "media";
  const reference = storage === "ref" && !media;
  if (override.type === "relation" && !reference) {
    return {
      code: "preset/relation-without-reference",
      message: `preset: ${where} is shown as "relation", but the model stores it as ${media ? "ref to media" : storage}, so the relation has no target collection`,
      hint: "declare the field as a ref to the target collection, or remove type and relation from the override",
    };
  }
  if (reference && isRecord(override.relation) && override.relation.many === true) {
    return {
      code: "preset/relation-many",
      message: `preset: ${where} sets relation.many, but a collection field stores one id`,
      hint: "remove many; keep a list in a block prop or a repeater row",
    };
  }
  return undefined;
}

/**
 * The relation settings in the `fieldOverrides` of `collectionsUi` that cannot work, judged by the storage type of
 * the field: `relation.many` on a `ref` to a collection, and a field shown as `relation` that is no such `ref`.
 * Overrides of repeater rows are not judged.
 */
export function relationSettingProblems(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
  fieldTypes: FieldTypes,
): PresetProblem[] {
  return Object.entries(collectionsUi ?? {}).flatMap(([name, ui]) => {
    if (!isRecord(ui) || !isRecord(ui.fieldOverrides)) return [];
    return Object.entries(ui.fieldOverrides).flatMap(([field, override]) => {
      const model = collections[name]?.fields[field];
      const problem = isRecord(override) ? problemOf(`collectionsUi "${name}" field "${field}"`, model, override, fieldTypes) : undefined;
      return problem === undefined ? [] : [problem];
    });
  });
}
