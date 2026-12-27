import {
  ADDRESS_MARK,
  FILLED_MARKS,
  HTML_MARK,
  REFERENCE_MARKS,
} from '@michaelthielemann/kestrel-contracts/helpers/schema-marks'
import { schemaWalk, unreadMarksText } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import type { FieldTypes } from './field-types'
import { matchesPattern } from './schema-pattern'

/**
 * Throws for a declared field type with a mark at a place the server does not read. Every declared type is checked,
 * so this also refuses what the server starts with because it never compiles that schema: a type no field uses,
 * `x-kestrel-ref` with the `references` feature off, and `x-kestrel-filled`, `x-kestrel-address` or `x-kestrel-ref` in
 * a type that only a `json` field is shown as.
 */
export function assertReadMarks(fieldTypes: FieldTypes): void {
  const problems = Object.entries(fieldTypes).flatMap(([type, { schema }]) => {
    const unread = schemaWalk(schema, matchesPattern).unread([
      HTML_MARK,
      ADDRESS_MARK,
      ...FILLED_MARKS,
      ...REFERENCE_MARKS,
    ])
    return unread.length === 0 ? [] : [`shared/field-types.ts, field type "${type}": ${unreadMarksText(unread)}`]
  })
  if (problems.length > 0) throw new Error(`[kestrel] ${problems.join('\n')}`)
}
