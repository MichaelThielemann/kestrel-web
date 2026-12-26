import type { Translate } from '../actions/types'
import type { BlockErrors, RowErrors } from '../composables/useEditFormValidation'
import { findInTree } from './block-tree'
import { documentReferences, referencePlace } from './document-references'
import { blocksOf } from './edit-form'
import { fieldLabel } from './field-label'
import { blockPointers } from './gap-marks'
import { markedPlaces, type FormMark, type GapSchema, type MarkedPlace } from './gap-places'
import { onePerPlace } from './one-per-place'
import { rowProblems } from './row-errors'

/** What a form marks in its fields, in the rows of its repeaters and in its blocks, with the document they stand in. */
export interface MarkedDocument {
  errors: Record<string, string>
  rowErrors: RowErrors
  blockErrors: BlockErrors
  /** The input the fields and rows hold without a value, which stands for whatever else is wrong at its place. */
  held: readonly { pointer: string, cause: string }[]
  /** The same for a field of the block `id`; `path` leads into its rows. */
  heldCause: (id: string, field: string, path: readonly string[]) => string | undefined
  values: Record<string, unknown>
  /** The field that holds the blocks; empty where the document has none. */
  blocksField: string
  schema: GapSchema
}

function fieldMarks({ errors, values, blocksField, schema }: MarkedDocument, lang: string, t: Translate): FormMark[] {
  const document = { fields: schema.fields, values, blocksField, blocks: [] }
  const hidden = documentReferences(document).filter((reference) => reference.hidden !== undefined)
  return Object.entries(errors).filter(([, cause]) => cause).map(([name, cause]) => {
    const pointer = `/${name}`
    const reference = hidden.find((held) => held.pointer === pointer)
    if (!reference) return { pointer, cause, label: name === blocksField ? t('editor.conflictBlocks') : fieldLabel(t, lang, name, schema.fields[name]) }
    const { where, pointer: leads, hiddenBy } = referencePlace(reference, document, lang, t)
    return { pointer, cause, label: where, leads, hiddenBy }
  })
}

function blockMarks({ blockErrors, heldCause, values, blocksField, schema }: MarkedDocument): FormMark[] {
  const blocks = blocksOf(values, blocksField)
  return [...blockErrors].flatMap(([id, marks]) => {
    const block = `/${blocksField}${blockPointers(blocks, new Set([id]))[0] ?? ''}`
    const type = findInTree(blocks, id)?.block.type
    const fields = schema.blocks.find((def) => def.name === type)?.fields
    return marks.map((mark) => {
      if (mark.field === undefined || mark.alias) return { pointer: block, cause: mark.message }
      const rows = fields?.[mark.field]?.type === 'repeater' ? mark.path ?? [] : []
      return { pointer: [block, 'props', mark.field, ...rows].join('/'), cause: heldCause(id, mark.field, mark.path ?? []) ?? mark.message }
    })
  })
}

/** The places a form marks, in the order it shows them: its fields from top to bottom, each with its rows, then its blocks. */
export function formMarks(form: MarkedDocument, lang: string, t: Translate): MarkedPlace[] {
  const rows = Object.entries(form.rowErrors).flatMap(([name, errors]) => rowProblems(`/${name}`, errors))
  const marked = [...fieldMarks(form, lang, t), ...rows, ...blockMarks(form)]
  const unmarked = form.held.filter(({ pointer }) => !marked.some((mark) => mark.pointer === pointer))
  return markedPlaces(onePerPlace([...marked, ...unmarked], form.held), form.values, form.schema, lang, t)
}
