import { boundaryCast } from '#kestrel/cast'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { withoutFinalPeriod } from './api-failure'
import { BLOCKS_FIELD } from './block-fields'
import { blockTypeLabel } from './block-tree'
import { humanizeFieldName } from './humanize'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'
import { isFieldVisible } from '#kestrel-admin/utils/kestrel'
import { conditionFields } from '#kestrel-core/condition'

const SHOWN = 3

/** The empty required fields of one language, as an answer lists them: JSON Pointers into the document and how many there are in all. */
export interface GapGroup {
  locale?: string
  paths: string[]
  total: number
  /** The document of this language, `null` where it is not known; absent, it is the one shown, or not known for another language. */
  document?: GapDocument
}

/** The document the pointers of gaps lead into; `null` where the caller does not have it, and then nothing is said about its values. */
export type GapDocument = Record<string, unknown> | null

/** The definitions the labels of a place come from. */
export interface GapSchema {
  fields: Record<string, SerializedField>
  blocks: readonly SerializedBlock[]
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)

/** The groups of the `gaps` of an answer; entries of another shape are left out. */
export function gapGroups(value: unknown): GapGroup[] {
  if (!Array.isArray(value)) return []
  return value.flatMap((entry: unknown) => {
    if (!isRecord(entry) || !Array.isArray(entry.paths) || typeof entry.total !== 'number') return []
    const paths = entry.paths.filter((path): path is string => typeof path === 'string')
    return [{ paths, total: entry.total, ...(typeof entry.locale === 'string' ? { locale: entry.locale } : {}) }]
  })
}

const nodeOf = (value: unknown): BlockNode | undefined => (isRecord(value) && typeof value.type === 'string' ? boundaryCast<BlockNode>(value, 'json') : undefined)

function sharedLabel(blocks: readonly SerializedBlock[], name: string, lang: string): string | null {
  const labels = new Set(blocks.flatMap((def) => (def.fields[name] ? [resolveLocalized(def.fields[name].label, lang)] : [])))
  const [label] = labels
  return labels.size === 1 ? label ?? null : null
}

const tokensOf = (pointer: string) => pointer.split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))

/** The label of the field `name` in the admin language, or its name in words where it has none. */
export const labelOf = (field: SerializedField | undefined, name: string, lang: string) => resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)

function hidingFields(fields: Record<string, SerializedField>, name: string, holder: unknown, lang: string, inProps: boolean): string {
  const field = fields[name]
  if (!isRecord(holder) || !field?.condition) return ''
  const defaults = inProps ? Object.fromEntries(Object.entries(fields).flatMap(([key, other]) => (other.default === undefined ? [] : [[key, other.default]]))) : {}
  if (isFieldVisible(field, { ...defaults, ...holder })) return ''
  return [...new Set(conditionFields(field.condition))].map((other) => labelOf(fields[other], other, lang)).join(', ')
}

function walkPlace(pointer: string, document: GapDocument, schema: GapSchema, lang: string, t: Translate): { name: string, hiddenBy: string } {
  let hiddenBy = ''
  let inProps = false
  const tokens = tokensOf(pointer)
  const defs = Object.fromEntries(schema.blocks.map((def) => [def.name, def]))
  const unnamed = (position: number) => t('editor.conflictBlockLabel', { block: t('gaps.block'), position })
  const parts: string[] = []
  let fields: Record<string, SerializedField> = schema.fields
  let value: unknown = document
  let i = 0
  while (i < tokens.length) {
    const name = tokens[i] ?? ''
    const field: SerializedField | undefined = fields[name]
    const label = labelOf(field, name, lang)
    hiddenBy ||= hidingFields(fields, name, value, lang, inProps)
    value = isRecord(value) ? value[name] : undefined
    const index = Number(tokens[i + 1])
    if (tokens[i + 1] === undefined || !Number.isInteger(index)) {
      parts.push(label)
      break
    }
    const row: unknown = Array.isArray(value) ? value[index] : undefined
    i += 2
    if (field?.type !== 'blocks' && !(name === BLOCKS_FIELD && fields === schema.fields)) {
      parts.push(label, t('gaps.row', { n: index + 1 }))
      fields = boundaryCast<Record<string, SerializedField>>(field?.options?.fields ?? {}, 'json')
      value = row
      inProps = false
      continue
    }
    let node = nodeOf(row)
    const named = (entry: BlockNode | undefined, position: number) => (entry
      ? t('editor.conflictBlockLabel', { block: blockTypeLabel({ id: entry.id ?? '', type: entry.type, props: {} }, defs[entry.type], lang), position })
      : unnamed(position))
    parts.push(named(node, index + 1))
    while (tokens[i] === 'slots') {
      const slot = tokens[i + 1] ?? ''
      const at = Number(tokens[i + 2])
      const def = node ? defs[node.type] : undefined
      const held: unknown = node?.slots?.[slot]
      const slotName = (def?.slots?.length ?? 0) > 1 ? slotLabel(def, slot, lang) : null
      if (slotName !== null) parts.push(slotName)
      node = nodeOf(Array.isArray(held) ? held[at] : undefined)
      parts.push(named(node, at + 1))
      i += 3
    }
    if (tokens[i] === 'props') i += 1
    if (!node) {
      const shared = sharedLabel(schema.blocks, tokens[i] ?? '', lang)
      if (shared !== null) parts.push(shared)
      break
    }
    fields = defs[node.type]?.fields ?? {}
    value = node.props ?? {}
    inProps = true
  }
  return { name: parts.join(' › '), hiddenBy }
}

/** The name of the place `pointer` points at in `document`, from the labels of the blocks, rows and fields on the way. */
export function placeName(pointer: string, document: GapDocument, schema: GapSchema, lang: string, t: Translate): string {
  return walkPlace(pointer, document, schema, lang, t).name
}

/** A place a notice names and, in an editor, leads to. */
export interface PlaceLink {
  label: string
  /** Where `label` begins in the text; absent where its first appearance after the place before is meant. */
  at?: number
  /** The JSON Pointer of the place in the document shown, or the key of a row; absent where the place cannot be gone to. */
  pointer?: string
  /** The other language the place lies in, which is where it is filled. */
  locale?: string
  /** The fields whose values hide the place, by label, where a condition takes it off screen. */
  hiddenBy?: string
}

function placed(groups: readonly GapGroup[], document: GapDocument, schema: GapSchema, lang: string, t: Translate, shown: string | undefined) {
  const all = new Map<string, Omit<PlaceLink, 'label'>>()
  for (const group of groups) {
    const here = group.locale === undefined || group.locale === shown
    for (const pointer of group.paths) {
      const values = group.document ?? (here && group.document === undefined ? document : null)
      const { name, hiddenBy } = walkPlace(pointer, values, schema, lang, t)
      const place = `${name}${hiddenBy && ` ${t('gaps.hiddenBy', { fields: hiddenBy })}`}`
      const label = here ? place : `${place} (${group.locale?.toUpperCase()})`
      if (!all.has(label)) all.set(label, { ...(hiddenBy ? { hiddenBy } : {}), ...(here ? (hiddenBy ? {} : { pointer }) : { locale: group.locale }) })
    }
  }
  return [...all]
}

/** The places of empty required fields for a sentence, at most three over all languages; places that read alike are named once and a language is named when it is not `shown`. */
export function gapPlaces(groups: readonly GapGroup[], document: GapDocument, schema: GapSchema, lang: string, t: Translate, shown?: string): string {
  const all = placed(groups, document, schema, lang, t, shown).map(([label]) => label)
  const places = all.slice(0, SHOWN).join(', ')
  const rest = all.length - Math.min(all.length, SHOWN) + groups.reduce((sum, group) => sum + Math.max(0, group.total - group.paths.length), 0)
  return rest > 0 ? t('gaps.more', { places, n: rest }) : places
}

/** The places `gapPlaces` names that lie in the document shown, to lead to from their names. */
export function gapPlaceLinks(groups: readonly GapGroup[], document: GapDocument, schema: GapSchema, lang: string, t: Translate, shown?: string): PlaceLink[] {
  return placed(groups, document, schema, lang, t, shown).slice(0, SHOWN).map(([label, place]) => ({ label, ...place }))
}

/** The first three refused places of the document shown, each with what is wrong there, and their names to lead to. */
export function problemPlaces(problems: readonly { pointer: string, cause: string }[], document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): { text: string, links: PlaceLink[] } {
  const shown = problems.slice(0, SHOWN).map(({ pointer, cause }) => ({ pointer, cause, label: placeName(pointer, document, schema, lang, t) }))
  const places = shown.map(({ label, cause }) => `${label}: ${withoutFinalPeriod(cause)}`).join('; ')
  const rest = problems.length - shown.length
  return { text: rest > 0 ? t('gaps.more', { places, n: rest }) : places, links: shown.map(({ label, pointer }) => ({ label, pointer })) }
}
