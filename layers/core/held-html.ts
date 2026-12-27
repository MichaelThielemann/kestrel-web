import { schemaWalk } from '@michaelthielemann/kestrel-contracts/helpers/schema-walk'
import { HTML_MARK } from '@michaelthielemann/kestrel-contracts/helpers/schema-marks'
import type { SerializedBlock, SerializedField } from './app/types/kestrel'
import { declaredSchema, marksHtml } from './declared-schema'
import type { FieldTypeDefinition } from './field-types'
import { blockFieldValues, fieldValues, type PlacedValue, type ValuePath } from './held-references'
import { matchesPattern } from './schema-pattern'

/** The declared field types, by name, as far as their HTML is read. */
export type HtmlTypes = Readonly<Record<string, FieldTypeDefinition>>

/** A text that the server cleans as HTML whenever it stores it. */
export interface HeldHtml {
  /** Where the field stands that holds it. */
  path: ValuePath
  field: SerializedField
  html: string
  /** The id of the block the field belongs to. */
  blockId?: string
}

function htmlIn(field: SerializedField, value: unknown, types: HtmlTypes): string[] {
  if (field.type === 'richtext') return typeof value === 'string' ? [value] : []
  const type = Object.hasOwn(types, field.type) ? types[field.type] : undefined
  const schema = type === undefined ? {} : declaredSchema(type)
  const found: string[] = []
  if (!marksHtml(schema)) return found
  schemaWalk(schema, matchesPattern).mapStrings(value, (text, judges) => {
    if (judges.some((judge) => judge.some((node) => HTML_MARK.marks(node)))) found.push(text)
    return text
  })
  return found
}

const held = (placed: PlacedValue & { blockId?: string }, types: HtmlTypes): HeldHtml[] =>
  htmlIn(placed.field, placed.value, types).map((html) => ({
    path: placed.path,
    field: placed.field,
    html,
    ...(placed.blockId === undefined ? {} : { blockId: placed.blockId }),
  }))

/** The HTML that `fields` hold in `values`, and that in the rows of their repeaters at any depth. `at` is where `values` stands in the document. */
export function heldHtml(
  fields: Readonly<Record<string, SerializedField>>,
  values: unknown,
  types: HtmlTypes,
  at: ValuePath = [],
): HeldHtml[] {
  return fieldValues(fields, values, at).flatMap((placed) => held(placed, types))
}

/** The HTML that the blocks in `nodes` hold, and that in their slots at any depth; a block of a type `blocks` does not have is left out. */
export function blockHtml(
  blocks: ReadonlyMap<string, SerializedBlock>,
  nodes: unknown,
  types: HtmlTypes,
  at: ValuePath = [],
): HeldHtml[] {
  return blockFieldValues(blocks, nodes, at).flatMap((placed) => held(placed, types))
}
