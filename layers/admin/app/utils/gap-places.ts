import { boundaryCast } from '#kestrel/cast'
import type { BlockNode } from '#kestrel-admin/types/api'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { BLOCKS_FIELD } from './block-fields'
import { blockLabel } from './conflict-blocks'
import { humanizeFieldName } from './humanize'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'
import { slotLabel } from './slot-label'

const SHOWN = 3

/** The empty required fields of one language, as an answer lists them: JSON Pointers into the document and how many there are in all. */
export interface GapGroup {
  locale?: string
  paths: string[]
  total: number
  /** The document of this language, where the groups do not share one. */
  document?: Record<string, unknown>
}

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

const aliasOf = (node: BlockNode): string | undefined => {
  const alias: unknown = Reflect.get(node, 'alias')
  return typeof alias === 'string' ? alias : undefined
}

function placeOf(pointer: string, document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): string {
  const tokens = pointer.split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
  const defs = Object.fromEntries(schema.blocks.map((def) => [def.name, def]))
  const unnamed = (position: number) => t('editor.conflictBlockLabel', { block: t('gaps.block'), position })
  const parts: string[] = []
  let fields: Record<string, SerializedField> = schema.fields
  let value: unknown = document
  let i = 0
  while (i < tokens.length) {
    const name = tokens[i] ?? ''
    const field: SerializedField | undefined = fields[name]
    const label = resolveLocalized(field?.label, lang) ?? humanizeFieldName(name)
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
      continue
    }
    let node = nodeOf(row)
    const named = (entry: BlockNode | undefined, position: number) => (entry ? blockLabel(t, lang, defs, entry, aliasOf(entry), { position, order: 0 }) : unnamed(position))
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
    fields = node ? defs[node.type]?.fields ?? {} : {}
    value = node?.props
  }
  return parts.join(' › ')
}

/** The places of empty required fields for a sentence, at most three over all languages; a language is named when it is not `shown`. */
export function gapPlaces(groups: readonly GapGroup[], document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate, shown?: string): string {
  const listed = groups.flatMap((group) => group.paths.map((path) => ({ path, locale: group.locale, held: group.document ?? document }))).slice(0, SHOWN)
  const places = listed.map(({ path, locale, held }) => {
    const place = placeOf(path, held, schema, lang, t)
    return locale === undefined || locale === shown ? place : `${place} (${locale.toUpperCase()})`
  }).join(', ')
  const rest = groups.reduce((sum, group) => sum + group.total, 0) - listed.length
  return rest > 0 ? t('gaps.more', { places, n: rest }) : places
}
