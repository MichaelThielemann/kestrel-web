import { boundaryCast } from '#kestrel/cast'
import type { SerializedBlock, SerializedField } from '#kestrel-admin/types/kestrel'
import { blockTypeLabel, type BlockRow } from './block-tree'
import { humanizeFieldName } from './humanize'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'

const SHOWN = 3

/** The empty required fields of one language, as an answer lists them: JSON Pointers into the document and how many there are in all. */
export interface GapGroup {
  locale?: string
  paths: string[]
  total: number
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

function placeOf(pointer: string, document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): string {
  const tokens = pointer.split('/').slice(1).map((token) => token.replace(/~1/g, '/').replace(/~0/g, '~'))
  const parts: string[] = []
  let fields: Record<string, SerializedField> = schema.fields
  let value: unknown = document
  let i = 0
  while (i < tokens.length) {
    const name = tokens[i] ?? ''
    const field: SerializedField | undefined = fields[name]
    const label = resolveLocalized(field?.label, lang) ?? (field ? humanizeFieldName(name) : name)
    value = isRecord(value) ? value[name] : undefined
    const index = Number(tokens[i + 1])
    if (tokens[i + 1] === undefined || !Number.isInteger(index)) {
      parts.push(label)
      break
    }
    const row: unknown = Array.isArray(value) ? value[index] : undefined
    i += 2
    if (field?.type === 'repeater') {
      parts.push(label, t('gaps.row', { n: index + 1 }))
      fields = boundaryCast<Record<string, SerializedField>>(field.options?.fields ?? {}, 'json')
      value = row
      continue
    }
    let block = isRecord(row) ? boundaryCast<BlockRow>(row, 'json') : undefined
    if (!block) {
      parts.push(label, t('gaps.block', { n: index + 1 }))
      break
    }
    let def = schema.blocks.find((entry) => entry.name === block?.type)
    parts.push(blockTypeLabel(block, def, lang))
    while (block && tokens[i] === 'slots') {
      const slot: unknown = block?.slots?.[tokens[i + 1] ?? '']
      const at = Number(tokens[i + 2])
      const child: unknown = Array.isArray(slot) ? slot[at] : undefined
      block = isRecord(child) ? boundaryCast<BlockRow>(child, 'json') : undefined
      def = schema.blocks.find((entry) => entry.name === block?.type)
      parts.push(block ? blockTypeLabel(block, def, lang) : t('gaps.block', { n: at + 1 }))
      i += 3
    }
    if (!block) break
    if (tokens[i] === 'props') i += 1
    fields = def?.fields ?? {}
    value = block?.props
  }
  return parts.join(' › ')
}

function listed(group: GapGroup, document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): string {
  const places = group.paths.slice(0, SHOWN).map((path) => placeOf(path, document, schema, lang, t)).join(', ')
  const rest = group.total - Math.min(group.paths.length, SHOWN)
  return rest > 0 ? t('gaps.more', { places, n: rest }) : places
}

/** The places of empty required fields for a sentence: with one language it is handed back apart, several are named before their places. */
export function gapPlaces(groups: readonly GapGroup[], document: Record<string, unknown>, schema: GapSchema, lang: string, t: Translate): { locale?: string, places: string } {
  const [first] = groups
  if (groups.length === 1 && first) return { ...(first.locale === undefined ? {} : { locale: first.locale.toUpperCase() }), places: listed(first, document, schema, lang, t) }
  return { places: groups.map((group) => `${(group.locale ?? '').toUpperCase()}: ${listed(group, document, schema, lang, t)}`).join('; ') }
}
