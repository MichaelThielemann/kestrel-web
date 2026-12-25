import { isRecord } from "./module-config";
import type { PresetProblem } from "./checkPreset";

function problemOf(where: string, model: Record<string, unknown>, override: Record<string, unknown>): PresetProblem | undefined {
  const reference = model.type === "ref" && model.to !== "media";
  if (override.type === "relation" && !reference) {
    return {
      code: "preset/relation-without-reference",
      message: `preset: ${where} is shown as "relation", but the model stores it as ${model.type === "ref" ? "ref to media" : String(model.type)}, so the relation has no target collection`,
      hint: "declare the field as a ref to the target collection, or remove type and relation from the override",
    };
  }
  if (isRecord(override.relation) && override.relation.many === true) {
    return {
      code: "preset/relation-many",
      message: `preset: ${where} sets relation.many, but a collection field stores one id`,
      hint: "remove many; keep a list in a block prop or a repeater row",
    };
  }
  return undefined;
}

/**
 * The relation settings in the `fieldOverrides` of `collectionsUi` that cannot work: `relation.many`, and a field
 * shown as `relation` whose model is no `ref` to a collection. Overrides of repeater rows are not judged.
 */
export function relationSettingProblems(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
): PresetProblem[] {
  return Object.entries(collectionsUi ?? {}).flatMap(([name, ui]) => {
    if (!isRecord(ui) || !isRecord(ui.fieldOverrides)) return [];
    return Object.entries(ui.fieldOverrides).flatMap(([field, override]) => {
      const model = collections[name]?.fields[field];
      const problem = !isRecord(model) || !isRecord(override) ? undefined : problemOf(`collectionsUi "${name}" field "${field}"`, model, override);
      return problem === undefined ? [] : [problem];
    });
  });
}
