import { join } from "node:path";
import type { Finding, SourceRule } from "@michaelthielemann/kestrel-upgrade/plugin";
import { BUILTIN_FIELD_TYPES } from "../field-types";
import { FIELD_TYPES_ENTRY } from "../modules/consumer-entries/field-types-entry";
import { docsAnchor, lineOf } from "./ruleHelpers";

const RULE = "model/builtin-field-type-name";

/**
 * A type declared in `shared/field-types.ts` under the name of a field type the layer now builds in, such as
 * `dateRange`, `time` or `timeZone`: `defineFieldTypes()` refuses it, so the build stops until the project's type is renamed.
 */
export const builtinFieldTypeNameRule: SourceRule = {
  id: RULE,
  since: "4.0.0",
  needs: "source",
  check(ctx) {
    const file = join(ctx.root, FIELD_TYPES_ENTRY);
    const source = ctx.readFile(file);
    if (source === undefined) return [];
    const findings: Finding[] = [];
    for (const name of Object.keys(BUILTIN_FIELD_TYPES)) {
      const declared = new RegExp(`(?<![\\w$])["']?${name}["']?\\s*:`).exec(source);
      if (declared === null) continue;
      findings.push({
        id: `${RULE}:${name}`,
        rule: RULE,
        severity: "error",
        tier: "source",
        where: { file },
        message: `${FIELD_TYPES_ENTRY} declares a field type "${name}" at line ${lineOf(source, declared.index)}, a name kestrel-web now builds in, so defineFieldTypes() refuses it`,
        suggestion: `rename your type, in ${FIELD_TYPES_ENTRY} and in every field and block prop that names it, or move its fields to the built-in "${name}" type`,
        fix: { kind: "manual" },
        docs: docsAnchor("model-builtin-field-type-name"),
      });
    }
    return findings;
  },
};
