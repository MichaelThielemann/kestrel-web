import { isLegacyMediaAccept, legacyMediaAccept, mediaAcceptProblem } from "../app/utils/media-accept";

function recordOf(value: unknown): object | undefined {
  return typeof value === "object" && value !== null ? value : undefined;
}

function isMediaField(model: object | undefined, override: object): boolean {
  const type: unknown = Reflect.get(override, "type");
  if (type !== undefined) return type === "media";
  return model !== undefined && Reflect.get(model, "type") === "ref" && Reflect.get(model, "to") === "media";
}

function mediaOptions(model: object | undefined, field: object, path: string): { path: string; options: object }[] {
  const options = recordOf(Reflect.get(field, "options")) ?? {};
  if (isMediaField(model, field)) return [{ path, options }];
  if (Reflect.get(field, "type") !== "repeater") return [];
  return Object.entries(recordOf(Reflect.get(options, "fields")) ?? {}).flatMap(([name, raw]) => {
    const row = recordOf(raw);
    return row === undefined ? [] : mediaOptions(undefined, row, `${path}.${name}`);
  });
}

/**
 * The `accept` options of the media fields `collectionsUi` overrides, those in the rows of a repeater included:
 * `problems` for a list that is empty or names something that is not a media type, `warnings` for a single string
 * other than `"any"` and `"image"`, which the field takes as `"any"`. Each message names the collection and the field,
 * one in a row as `items.picture`.
 */
export function mediaAcceptOverrideFindings(
  collections: Record<string, { fields: Record<string, unknown> }>,
  collectionsUi: Record<string, unknown> | undefined,
): { problems: string[]; warnings: { message: string; hint: string }[] } {
  const problems: string[] = [];
  const warnings: { message: string; hint: string }[] = [];
  for (const [name, ui] of Object.entries(collectionsUi ?? {})) {
    const overrides = recordOf(Reflect.get(recordOf(ui) ?? {}, "fieldOverrides"));
    if (overrides === undefined) continue;
    for (const [field, raw] of Object.entries(overrides)) {
      const override = recordOf(raw);
      if (override === undefined) continue;
      for (const { path, options } of mediaOptions(recordOf(collections[name]?.fields[field]), override, field)) {
        const accept: unknown = Reflect.get(options, "accept");
        const where = `collectionsUi "${name}" field "${path}"`;
        const problem = mediaAcceptProblem(accept);
        if (problem !== undefined) problems.push(`${where} ${problem}`);
        else if (isLegacyMediaAccept(accept)) warnings.push(legacyMediaAccept(where, accept));
      }
    }
  }
  return { problems, warnings };
}
