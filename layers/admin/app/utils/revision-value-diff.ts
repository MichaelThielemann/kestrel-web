import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedField } from '#kestrel-admin/types/kestrel'
import { flattenBlockTree } from './block-flatten'
import { isEmptyValue } from './kestrel/empty-value'
import { dropEmpty, hasDefault, stable } from './revision-normalize'
import { bodyOf } from './richtext/gone-content'
import type { RichtextLoss } from './richtext-loss'
import { richtextDifference } from './revision-richtext-diff'
import { withoutSourceBreaks } from './richtext/source-breaks'
import { alignLists, diffWords, richtextPlainText, type WordOp } from './revision-word-diff'

export interface DiffSides {
  /** The side that does not store the value although its field has a default; what the site showed then is not known. */
  notStored?: 'before' | 'after'
}

export interface WordsDiff extends DiffSides {
  kind: 'words'
  ops: WordOp[]
  /** Richtext whose text is equal in both values while the markup differs. */
  formattingOnly: boolean
  /** Set where the markup differs only in the `start` or `type` of numbered lists. */
  numberingOnly?: true
  /** The pictures, tables, anchors and formats of richtext that only the first value holds. */
  gone?: RichtextLoss
  /** The pictures, tables, anchors and formats of richtext that only the second value holds. */
  come?: RichtextLoss
}

export interface WholeValueDiff extends DiffSides {
  kind: 'value'
  before: unknown
  after: unknown
}

export interface RowsDiff extends DiffSides {
  kind: 'rows'
  rows: RowDiff[]
  /** The number of rows that are equal in both lists. */
  unchanged: number
  /** The number of rows of the second list. */
  total: number
}

/** What differs in one field value: text word by word, a list of rows row by row, anything else as a whole. */
export type ValueDiff = WordsDiff | WholeValueDiff | RowsDiff

export interface FieldChange {
  name: string
  diff: ValueDiff
}

export interface RowDiff {
  status: 'added' | 'removed' | 'changed'
  /** 1-based place of the row in the second list; in the first list for `removed`. */
  position: number
  fields: FieldChange[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isField(value: unknown): value is SerializedField {
  return isRecord(value) && typeof value.type === 'string'
}

function subFields(field: SerializedField | undefined): Record<string, SerializedField> {
  const raw = field?.options?.fields
  if (!isRecord(raw)) return {}
  return Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, SerializedField] => isField(entry[1])))
}

function withoutNumbering(html: string): string {
  const body = bodyOf(withoutSourceBreaks(html))
  for (const list of body.querySelectorAll('ol')) {
    list.removeAttribute('start')
    list.removeAttribute('type')
  }
  return body.innerHTML
}

function blank(value: unknown): boolean {
  return isEmptyValue(value) || (isRecord(value) && Object.keys(value).length === 0)
}

function asRows(value: unknown): Record<string, unknown>[] {
  return Array.isArray(value) ? value.filter(isRecord) : []
}

function rowFields(fields: Record<string, SerializedField>, before: Record<string, unknown> | undefined, after: Record<string, unknown> | undefined): FieldChange[] {
  const changes: FieldChange[] = []
  for (const name of Object.keys(fields)) {
    const diff = diffValue(fields[name], before?.[name], after?.[name])
    if (diff) changes.push({ name, diff })
  }
  return changes
}

function diffRows(field: SerializedField, before: unknown, after: unknown): ValueDiff | null {
  const fields = subFields(field)
  if (Object.keys(fields).length === 0) return { kind: 'value', before, after }
  const known = (row: Record<string, unknown>): string => {
    const shown = Object.fromEntries(Object.keys(fields).map((name) => [name, row[name]]))
    return stable(dropEmpty(shown))
  }
  const rowsBefore = asRows(before)
  const rowsAfter = asRows(after)
  const pairs = alignLists(rowsBefore.map(known), rowsAfter.map(known))

  const rows: RowDiff[] = []
  let unchanged = pairs.length
  let i = 0
  let j = 0
  const gap = (toI: number, toJ: number): void => {
    const common = Math.min(toI - i, toJ - j)
    for (let k = 0; k < common; k++) {
      const fieldsChanged = rowFields(fields, rowsBefore[i + k], rowsAfter[j + k])
      if (fieldsChanged.length) rows.push({ status: 'changed', position: j + k + 1, fields: fieldsChanged })
      else unchanged++
    }
    for (let k = common; k < toI - i; k++) rows.push({ status: 'removed', position: i + k + 1, fields: rowFields(fields, rowsBefore[i + k], undefined) })
    for (let k = common; k < toJ - j; k++) rows.push({ status: 'added', position: j + k + 1, fields: rowFields(fields, undefined, rowsAfter[j + k]) })
  }
  for (const [pairI, pairJ] of pairs) {
    gap(pairI, pairJ)
    i = pairI + 1
    j = pairJ + 1
  }
  gap(rowsBefore.length, rowsAfter.length)

  if (!rows.length) return null
  return { kind: 'rows', rows, unchanged, total: rowsAfter.length }
}

/**
 * What differs between two values of one field, `null` when they are equal (empty values count as equal).
 * `text`, `slug` and unknown fields holding strings are compared word by word, `richtext` by its plain text,
 * a `repeater` row by row with the same comparison for each field of a row, every other field as a whole.
 */
export function diffValue(field: SerializedField | undefined, before: unknown, after: unknown): ValueDiff | null {
  if (blank(before) && blank(after)) return null
  if (stable(dropEmpty({ value: before })) === stable(dropEmpty({ value: after }))) return null

  if (field?.type === 'repeater') return diffRows(field, before, after)
  if (field?.type === 'richtext' && typeof before === 'string' && typeof after === 'string' && withoutSourceBreaks(before) === withoutSourceBreaks(after)) return null

  const isRichtext = field?.type === 'richtext'
  const textual = isRichtext || field === undefined || field.type === 'text' || field.type === 'slug'
  if (textual && (typeof before === 'string' || isEmptyValue(before)) && (typeof after === 'string' || isEmptyValue(after))) {
    const textBefore = typeof before === 'string' ? (isRichtext ? richtextPlainText(before) : before) : ''
    const textAfter = typeof after === 'string' ? (isRichtext ? richtextPlainText(after) : after) : ''
    const ops = diffWords(textBefore, textAfter)
    const { gone, come } = isRichtext && typeof before === 'string' && typeof after === 'string' ? richtextDifference(before, after, ops) : {}
    const objects = [gone, come].some((side) => side && side.pictures.length + side.tables + side.anchors > 0)
    const formattingOnly = isRichtext && textBefore === textAfter && !objects
    const numberingOnly = formattingOnly && typeof DOMParser !== 'undefined' && withoutNumbering(String(before)) === withoutNumbering(String(after))
    return { kind: 'words', ops, formattingOnly, ...(numberingOnly ? { numberingOnly } : {}), ...(gone ? { gone } : {}), ...(come ? { come } : {}) }
  }
  return { kind: 'value', before, after }
}

function diffProp(field: SerializedField | undefined, before: unknown, after: unknown): ValueDiff | null {
  const diff = diffValue(field, before, after)
  if (!hasDefault(field) || (before === undefined) === (after === undefined)) return diff
  const notStored = before === undefined ? 'before' : 'after'
  if (diff === null || (diff.kind === 'words' && diff.formattingOnly)) return { kind: 'value', before, after, notStored }
  return { ...diff, notStored }
}

/**
 * The props that differ in the blocks present in both trees with the same id and type, by block id. A prop with a
 * default that only one side stores is always a difference, with the other side as `notStored`: the default may have
 * been another one when the version was stored. Returns nothing for a tree whose blocks cannot be told apart (a missing
 * or repeated id).
 */
export function blockPropDiffs(
  before: readonly BlockNode[],
  after: readonly BlockNode[],
  definitions: Record<string, Record<string, SerializedField>>,
): Record<string, FieldChange[]> {
  const flatBefore = flattenBlockTree(before)
  const flatAfter = flattenBlockTree(after)
  if (!flatBefore || !flatAfter) return {}
  const earlier = new Map(flatBefore.map((block) => [block.id, block]))
  const result: Record<string, FieldChange[]> = {}
  for (const block of flatAfter) {
    const match = earlier.get(block.id)
    if (!match || match.type !== block.type) continue
    const fields = definitions[block.type]
    const props = fields ?? Object.fromEntries([...new Set([...Object.keys(match.props), ...Object.keys(block.props)])].map((name) => [name, undefined]))
    const changes: FieldChange[] = []
    for (const name of Object.keys(props)) {
      const diff = diffProp(props[name], match.props[name], block.props[name])
      if (diff) changes.push({ name, diff })
    }
    if (changes.length) result[block.id] = changes
  }
  return result
}
