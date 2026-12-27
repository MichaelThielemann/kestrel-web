import type { Translate } from '../actions/types'
import type { BlockErrors, BlockMarks, RowErrors } from '../composables/useEditFormValidation'
import { findInTree, type BlockRow } from './block-tree'
import { blocksOf } from './edit-form'
import { fieldLabel } from './field-label'
import { blockPointers } from './gap-marks'
import { markedPlaces, type FormMark, type GapSchema, type MarkedPlace } from './gap-places'
import { onePerPlace } from './one-per-place'
import { followRowErrors, insert, rowProblems, type RowErrorMap } from './row-errors'

/** What a form marks in its fields, in the rows of its repeaters and in its blocks, with the document they stand in. */
export interface MarkedDocument {
  errors: Record<string, string>
  rowErrors: RowErrors
  blockErrors: BlockErrors
  /** The input the fields and rows hold without a value, which stands for whatever else is wrong at its place. */
  held: readonly { pointer: string; cause: string }[]
  /** The same for a field of the block `id`; `path` leads into its rows. */
  heldCause: (id: string, field: string, path: readonly string[]) => string | undefined
  values: Record<string, unknown>
  /** The field that holds the blocks; empty where the document has none. */
  blocksField: string
  schema: GapSchema
}

function fieldMarks({ errors, blocksField, schema }: MarkedDocument, lang: string, t: Translate): FormMark[] {
  return Object.entries(errors)
    .filter(([, cause]) => cause)
    .map(([name, cause]) => ({
      pointer: `/${name}`,
      cause,
      label: name === blocksField ? t('editor.conflictBlocks') : fieldLabel(t, lang, name, schema.fields[name]),
    }))
}

function blockMarks({ blockErrors, heldCause, values, blocksField, schema }: MarkedDocument): FormMark[] {
  const blocks = blocksOf(values, blocksField)
  return [...blockErrors].flatMap(([id, marks]) => {
    const block = `/${blocksField}${blockPointers(blocks, new Set([id]))[0] ?? ''}`
    const type = findInTree(blocks, id)?.block.type
    const fields = schema.blocks.find((def) => def.name === type)?.fields
    return marks.map((mark) => {
      if (mark.field === undefined || mark.alias) return { pointer: block, cause: mark.message }
      const rows = fields?.[mark.field]?.type === 'repeater' ? (mark.path ?? []) : []
      return {
        pointer: [block, 'props', mark.field, ...rows].join('/'),
        cause: heldCause(id, mark.field, mark.path ?? []) ?? mark.message,
      }
    })
  })
}

/** The ids of the blocks `marks` stand in. */
export const markedBlocks = (marks: BlockErrors): Set<string> => new Set(marks.keys())

/** What `of` makes of the marks of each block, by the id of the block. */
export const perBlock = <T>(marks: BlockErrors, of: (list: BlockMarks, id: string) => T): Map<string, T> =>
  new Map([...marks].map(([id, list]) => [id, of(list, id)] as const))

/** `marks` with `list` in place of what block `id` had; an empty one takes its marks away. */
export function withBlockMarks(marks: BlockErrors, id: string, list: BlockMarks): BlockErrors {
  const next = new Map(marks)
  if (list.length) next.set(id, list)
  else next.delete(id)
  return next
}

/** The places a form marks, in the order it shows them: its fields from top to bottom, each with its rows, then its blocks. */
export function formMarks(form: MarkedDocument, lang: string, t: Translate): MarkedPlace[] {
  const rows = Object.entries(form.rowErrors).flatMap(([name, errors]) => rowProblems(`/${name}`, errors))
  const marked = [...fieldMarks(form, lang, t), ...rows, ...blockMarks(form)]
  const unmarked = form.held.filter(({ pointer }) => !marked.some((mark) => mark.pointer === pointer))
  return markedPlaces(onePerPlace([...marked, ...unmarked], form.held), form.values, form.schema, lang, t)
}

const same = (one: unknown, other: unknown) => JSON.stringify(one) === JSON.stringify(other)

function followedRows(field: string, marks: BlockMarks, before: unknown, after: unknown): BlockMarks {
  const rows: RowErrorMap = {}
  for (const { path, message } of marks) if (path?.length) insert(rows, path, message)
  followRowErrors(rows, before, after)
  return rowProblems('', rows).map(({ pointer, cause }) => ({
    field,
    message: cause,
    path: pointer.split('/').slice(1),
  }))
}

function followed(marks: BlockMarks, was: BlockRow | undefined, now: BlockRow): BlockMarks {
  const [before, after] = [was?.props ?? {}, now.props ?? {}]
  const kept = marks.filter(({ field, alias }) => alias || (field !== undefined && same(before[field], after[field])))
  const edited = new Set(marks.filter((mark) => !kept.includes(mark)).flatMap(({ field }) => field ?? []))
  return [
    ...kept,
    ...[...edited].flatMap((field) =>
      followedRows(
        field,
        marks.filter((mark) => mark.field === field),
        before[field],
        after[field],
      ),
    ),
  ]
}

/**
 * The marks of the blocks after an edit from `before` to `after`: each stays with its value, also in a row that moved,
 * and goes with a value that changed, a block that changed as a whole or one that is gone. `empty` gives the marks of a
 * changed block that ask for a value, for the values it has now.
 */
export function followBlockMarks(
  marks: BlockErrors,
  before: BlockRow[],
  after: BlockRow[],
  isGap: (message: string) => boolean,
  empty: (id: string, marks: BlockMarks) => BlockMarks,
): BlockErrors {
  const next: BlockErrors = new Map()
  for (const [id, list] of marks) {
    const now = findInTree(after, id)?.block
    if (!now) continue
    const was = findInTree(before, id)?.block
    const left =
      was && same([was.props, was.hidden], [now.props, now.hidden])
        ? list
        : [
            ...followed(
              list.filter((mark) => !isGap(mark.message)),
              was,
              now,
            ),
            ...empty(id, list),
          ]
    if (left.length) next.set(id, left)
  }
  return next
}
