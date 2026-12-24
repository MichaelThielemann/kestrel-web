import { isLegacyMediaAccept, legacyMediaAccept, mediaAcceptProblem } from "../app/utils/media-accept";

function recordOf(value: unknown): object | undefined {
  return typeof value === "object" && value !== null ? value : undefined;
}

function isMediaField(model: object | undefined, override: object): boolean {
  const type: unknown = Reflect.get(override, "type");
  if (type !== undefined) return type === "media";
  return model !== undefined && Reflect.get(model, "type") === "ref" && Reflect.get(model, "to") === "media";
}

/**
 * The `accept` options of the media fields `collectionsUi` overrides: `problems` for a list that is empty or
 * names something that is not a media type, `warnings` for a single string other than `"any"` and `"image"`,
 * which the field takes as `"any"`. Each message names the collection and the field.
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
      if (override === undefined || !isMediaField(recordOf(collections[name]?.fields[field]), override)) continue;
      const accept: unknown = Reflect.get(recordOf(Reflect.get(override, "options")) ?? {}, "accept");
      const where = `collectionsUi "${name}" field "${field}"`;
      const problem = mediaAcceptProblem(accept);
      if (problem !== undefined) problems.push(`${where} ${problem}`);
      else if (isLegacyMediaAccept(accept)) warnings.push(legacyMediaAccept(where, accept));
    }
  }
  return { problems, warnings };
}
