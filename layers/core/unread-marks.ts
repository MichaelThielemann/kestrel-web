import { ADDRESS_MARK, FILLED_MARKS, HTML_MARK, REFERENCE_MARKS } from "@michaelthielemann/kestrel-contracts/helpers/schema-marks";
import { schemaWalk, unreadMarksText } from "@michaelthielemann/kestrel-contracts/helpers/schema-walk";
import type { FieldTypes } from "./field-types";
import { matchesPattern } from "./schema-pattern";

/** Throws for a field type with a mark at a place the server does not read, which it refuses to start with. */
export function assertReadMarks(fieldTypes: FieldTypes): void {
  const problems = Object.entries(fieldTypes).flatMap(([type, { schema }]) => {
    const unread = schemaWalk(schema, matchesPattern).unread([HTML_MARK, ADDRESS_MARK, ...FILLED_MARKS, ...REFERENCE_MARKS]);
    return unread.length === 0 ? [] : [`shared/field-types.ts, field type "${type}": ${unreadMarksText(unread)}`];
  });
  if (problems.length > 0) throw new Error(`[kestrel] ${problems.join("\n")}`);
}
