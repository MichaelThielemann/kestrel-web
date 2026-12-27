import type { Localized, SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { richtextWords } from './block-tree'
import { asFieldDef, valuesEqual } from './edit-form'
import { fieldContentEqual } from './field-content'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { subFieldsOf } from './sub-fields'
import { pluralRule } from './validation-text'
import type { ValueNames } from './value-names'
import { isLinkValue, linkParts, SEO_LABELS, seoLabelKey, type LinkPart } from './value-parts'
import { dateRangeDisplay, dateRangeMode, isDateRange } from './kestrel/date-range-value'
import { isEmptyValue } from './kestrel/empty-value'
import { datetimePrecision, isDatetimeField } from './kestrel/datetime-value'
import { formatFieldDate, formatFieldTime } from '#kestrel-core/app/utils/field-date'

const MAX_TEXT = 160
const LEAD = 60

interface Choice {
  value: string
  label: Localized
}

function isChoice(value: unknown): value is Choice {
  return (
    typeof value === 'object' &&
    value !== null &&
    'value' in value &&
    'label' in value &&
    typeof value.value === 'string'
  )
}

function shortened(text: string): string {
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT - 1).trimEnd()}…` : text
}

function choiceLabel(field: SerializedField | undefined, value: string, lang: string): string {
  const raw: unknown = field?.options?.choices
  const list: unknown[] = Array.isArray(raw) ? raw : []
  const choice = list.find((entry) => isChoice(entry) && entry.value === value)
  return (isChoice(choice) && resolveLocalized(choice.label, lang)) || value
}

/** What the wording of a value needs beyond the value and its field. */
export interface ValueContext {
  /** The name of the field, which tells the SEO area from other structured values. */
  name?: string
  /** What the person calls the record or file behind an id. */
  lookUp?: ValueNames
  /** Whether the site has a search of its own, which the noindex control then names too. */
  searched?: boolean
}

interface Part {
  key: string
  label: string | null
  text: string
}

const SEO_KEYS = Object.keys(SEO_LABELS)
const LINK_ORDER: readonly LinkPart['part'][] = ['target', 'url', 'email', 'tel', 'label', 'hash']
const LINK_LABELS: Partial<Record<LinkPart['part'], string>> = { label: 'field.link.text', hash: 'field.link.anchor' }

const RECORD_STATES = {
  pending: 'combobox.loading',
  missing: 'combobox.not_found',
  unavailable: 'combobox.not_loaded',
  found: 'combobox.not_loaded',
} as const

function recordName(
  t: Translate,
  context: ValueContext,
  id: string,
  collection: string | undefined,
  labelField?: string,
): string {
  const answer = context.lookUp?.(id, collection, labelField)
  if (answer === undefined || collection === undefined) return t('account.change.reference')
  return answer.name ?? t(RECORD_STATES[answer.state])
}

function fileName(t: Translate, context: ValueContext, id: string): string {
  const answer = context.lookUp?.(id)
  if (answer === undefined) return t('account.change.reference')
  const states = {
    pending: 'common.loading',
    missing: 'field.media.notFound',
    unavailable: 'combobox.not_loaded',
    found: 'combobox.not_loaded',
  } as const
  return answer.name ?? t(states[answer.state])
}

function isLinkOf(field: SerializedField | undefined, value: unknown): value is Record<string, unknown> {
  return field?.type === 'link' && isRecord(value) && isLinkValue(value)
}

function isSeoOf(
  field: SerializedField | undefined,
  context: ValueContext,
  value: unknown,
): value is Record<string, unknown> {
  return context.name === 'seo' && isRecord(value) && Object.keys(subFieldsOf(field)).length === 0
}

function linkValueParts(t: Translate, context: ValueContext, value: Record<string, unknown>): Part[] {
  const collection = typeof value.collection === 'string' ? value.collection : undefined
  const parts = linkParts(value, (id) => recordName(t, context, id, collection))
  return LINK_ORDER.flatMap((key) =>
    parts
      .filter((part) => part.part === key)
      .map(({ text }) => {
        const label = LINK_LABELS[key]
        return { key, label: label === undefined ? null : t(label), text }
      }),
  )
}

function seoPart(t: Translate, context: ValueContext, value: Record<string, unknown>, key: string): Part {
  const raw = value[key]
  const label = t(seoLabelKey(key, context.searched === true) ?? key)
  if (key === 'noindex') return { key, label, text: t(raw === true ? 'field.boolean.yes' : 'field.boolean.no') }
  return { key, label, text: typeof raw === 'string' && raw !== '' ? raw : t('editor.conflictValueEmpty') }
}

const isSet = (value: unknown): boolean => value !== null && value !== undefined && value !== ''

function seoParts(t: Translate, context: ValueContext, value: Record<string, unknown>): Part[] {
  return SEO_KEYS.filter((key) => isSet(value[key])).map((key) => seoPart(t, context, value, key))
}

function joined(t: Translate, parts: Part[], separator: string): string {
  if (!parts.length) return t('editor.conflictValueEmpty')
  return parts
    .map(({ label, text }) => (label === null ? shortened(text) : `${label}: ${shortened(text)}`))
    .join(separator)
}

/**
 * A short, readable rendering of a field value for the person who decides between two versions of it: text without
 * markup, choices by their label, yes or no, and a count for lists. Values of other shapes are described, not dumped.
 */
export function conflictValueText(
  t: Translate,
  lang: string,
  field: SerializedField | undefined,
  value: unknown,
  context: ValueContext = {},
): string {
  if (value === null || value === undefined || value === '') return t('editor.conflictValueEmpty')
  if (isLinkOf(field, value)) return joined(t, linkValueParts(t, context, value), '; ')
  if (isSeoOf(field, context, value)) return joined(t, seoParts(t, context, value), '\n')
  if (field?.type === 'media' && typeof value === 'string') return shortened(fileName(t, context, value))
  if (field?.type === 'relation' && typeof value === 'string')
    return shortened(recordName(t, context, value, field.relation?.collection, field.relation?.labelField))
  const rangeMode = field?.type === 'dateRange' ? dateRangeMode(asFieldDef(field)) : undefined
  if (rangeMode !== undefined && isDateRange(value, rangeMode)) {
    return dateRangeDisplay(value, lang, rangeMode) || t('editor.conflictValueEmpty')
  }
  if (
    field !== undefined &&
    isDatetimeField(asFieldDef(field)) &&
    typeof value === 'number' &&
    Number.isFinite(value)
  ) {
    return formatFieldDate(value, lang, datetimePrecision(asFieldDef(field)))
  }
  if (field?.type === 'time' && typeof value === 'string') return formatFieldTime(value, lang) || value
  if (typeof value === 'boolean') return t(value ? 'field.boolean.yes' : 'field.boolean.no')
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    if (field?.type === 'choice') return choiceLabel(field, value, lang)
    const text = field?.type === 'richtext' ? richtextWords(value) : value
    return text === '' ? t('editor.conflictValueEmpty') : shortened(text)
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return t('editor.conflictValueEmpty')
    if (field?.type === 'choice' && value.every((entry) => typeof entry === 'string'))
      return shortened(value.map((entry) => choiceLabel(field, entry, lang)).join(', '))
    const counted = field?.type === 'repeater' ? 'editor.conflictValueRows' : 'editor.conflictValueEntries'
    return t(pluralRule(lang, value.length) === 'one' ? `${counted}_one` : counted, { n: value.length })
  }
  return t('editor.conflictValueOther')
}

/** One entry of a list field that differs between the two versions, which entry it is and both versions of it. */
export interface ConflictItemPair {
  label: string
  stored: string
  mine: string
}

/** Both versions of one field as the conflict dialog shows them, and, where the two would read alike, what tells them apart. */
export interface ConflictValuePair {
  stored: string
  mine: string
  difference: string | null
  /** The differing entries of a list field, at most `MAX_ITEMS`; empty for any other field. */
  items: ConflictItemPair[]
}

const MAX_ITEMS = 5

type Sides = [stored: string, mine: string]

function itemTexts(
  t: Translate,
  lang: string,
  field: SerializedField | undefined,
  stored: unknown,
  mine: unknown,
  context: ValueContext,
): Sides {
  const fields = subFieldsOf(field)
  const own = field?.type === 'media' || field?.type === 'link' || field?.type === 'relation' ? field : undefined
  const missing = t('editor.conflictItemMissing')
  const rows = [stored, mine].every((value) => value === undefined || isRecord(value)) && Object.keys(fields).length > 0
  if (!rows) {
    if (stored === undefined) return [missing, conflictValueText(t, lang, own, mine, context)]
    if (mine === undefined) return [conflictValueText(t, lang, own, stored, context), missing]
    const pair = conflictValuePair(t, lang, own, stored, mine, context)
    return [pair.stored, pair.mine]
  }
  const before = isRecord(stored) ? stored : undefined
  const after = isRecord(mine) ? mine : undefined
  const parts = Object.entries(fields).map(([name, sub]) => ({
    name,
    label: resolveLocalized(sub.label, lang) ?? humanizeFieldName(name),
    pair: conflictValuePair(t, lang, sub, before?.[name], after?.[name], context),
  }))
  const side = (row: Record<string, unknown> | undefined, at: 'stored' | 'mine'): string =>
    row === undefined
      ? missing
      : parts
          .filter(({ name }) => row[name] !== undefined)
          .map(({ label, pair }) => `${label}: ${pair[at]}`)
          .join('\n')
  return [side(before, 'stored'), side(after, 'mine')]
}

function sameEntry(field: SerializedField | undefined, stored: unknown[], mine: unknown[], at: number): boolean {
  if (at >= stored.length || at >= mine.length) return false
  if (field?.type !== 'repeater') return valuesEqual(stored[at], mine[at])
  return fieldContentEqual(() => ({ fields: { rows: field }, blocksField: '', blockFields: {} }))(
    'rows',
    [stored[at]],
    [mine[at]],
  )
}

function differingItems(
  t: Translate,
  lang: string,
  field: SerializedField | undefined,
  stored: unknown[],
  mine: unknown[],
  context: ValueContext,
): ConflictItemPair[] {
  const items: ConflictItemPair[] = []
  for (let i = 0; i < Math.max(stored.length, mine.length) && items.length < MAX_ITEMS; i++) {
    if (sameEntry(field, stored, mine, i)) continue
    const [before, after] = itemTexts(t, lang, field, stored[i], mine[i], context)
    items.push({
      label: t(field?.type === 'repeater' ? 'editor.conflictRow' : 'editor.conflictItem', { n: i + 1 }),
      stored: before,
      mine: after,
    })
  }
  return items
}

function textOf(field: SerializedField | undefined, value: unknown): string | null {
  if (typeof value !== 'string' || field?.type === 'choice' || field?.type === 'media' || field?.type === 'relation')
    return null
  return field?.type === 'richtext' ? richtextWords(value) : value
}

function windowAt(text: string, start: number): string {
  const end = start + MAX_TEXT - 2
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
}

function partingTexts(stored: string, mine: string): [string, string] {
  if (stored.length <= MAX_TEXT && mine.length <= MAX_TEXT) return [stored, mine]
  let at = 0
  while (at < stored.length && stored[at] === mine[at]) at++
  const start = Math.max(0, at - LEAD)
  return [windowAt(stored, start), windowAt(mine, start)]
}

function partedSides(stored: Part[], mine: Part[]): [Part[], Part[]] {
  const texts = new Map<string, [string, string]>()
  for (const part of stored) {
    const other = mine.find((entry) => entry.key === part.key)
    if (other) texts.set(part.key, partingTexts(part.text, other.text))
  }
  const side = (parts: Part[], at: 0 | 1): Part[] =>
    parts.map((part) => ({ ...part, text: texts.get(part.key)?.[at] ?? part.text }))
  return [side(stored, 0), side(mine, 1)]
}

function differingKeys(stored: Record<string, unknown>, mine: Record<string, unknown>): string[] {
  const differing = [...new Set([...Object.keys(stored), ...Object.keys(mine)])].filter(
    (key) => !valuesEqual(stored[key], mine[key]),
  )
  const filled = differing.filter((key) => !isEmptyValue(stored[key]) || !isEmptyValue(mine[key]))
  return filled.length ? filled : differing
}

function differs(t: Translate, names: string[]): string | null {
  return names.length ? t('editor.conflictDiffersParts', { parts: [...new Set(names)].join(', ') }) : null
}

function linkPartName(t: Translate, key: string): string {
  const names: Record<string, string> = {
    id: 'editor.conflictLinkTarget',
    collection: 'editor.conflictLinkTarget',
    type: 'field.link.link_type',
    url: 'field.link.type_url',
    email: 'field.link.type_email',
    tel: 'field.link.type_phone',
    label: 'field.link.text',
    hash: 'field.link.anchor',
  }
  const named = names[key]
  return named === undefined ? humanizeFieldName(key) : t(named)
}

function linkPair(
  t: Translate,
  context: ValueContext,
  stored: Record<string, unknown>,
  mine: Record<string, unknown>,
): ConflictValuePair {
  const [own, other] = partedSides(linkValueParts(t, context, stored), linkValueParts(t, context, mine))
  const sides = { stored: joined(t, own, '; '), mine: joined(t, other, '; ') }
  const difference =
    sides.stored === sides.mine
      ? differs(
          t,
          differingKeys(stored, mine).map((key) => linkPartName(t, key)),
        )
      : null
  return { ...sides, difference, items: [] }
}

function seoPair(
  t: Translate,
  context: ValueContext,
  stored: Record<string, unknown>,
  mine: Record<string, unknown>,
): ConflictValuePair {
  const shown = (value: Record<string, unknown>, key: string): string => seoPart(t, context, value, key).text
  const changed = SEO_KEYS.filter((key) => shown(stored, key) !== shown(mine, key))
  const unshown = differingKeys(stored, mine)
    .filter((key) => !SEO_KEYS.includes(key))
    .map(humanizeFieldName)
  if (!changed.length)
    return {
      stored: joined(t, seoParts(t, context, stored), '\n'),
      mine: joined(t, seoParts(t, context, mine), '\n'),
      difference: differs(t, unshown),
      items: [],
    }
  const [own, other] = partedSides(
    changed.map((key) => seoPart(t, context, stored, key)),
    changed.map((key) => seoPart(t, context, mine, key)),
  )
  return { stored: joined(t, own, '\n'), mine: joined(t, other, '\n'), difference: differs(t, unshown), items: [] }
}

function differingEntries(field: SerializedField | undefined, stored: unknown[], mine: unknown[]): number {
  let n = 0
  for (let i = 0; i < Math.max(stored.length, mine.length); i++) if (!sameEntry(field, stored, mine, i)) n++
  return n
}

/**
 * Renders the stored and the own value of a field side by side. Long texts that share their beginning show the part
 * where they part; lists say how many entries differ and show both versions of each, objects say which of their parts.
 */
export function conflictValuePair(
  t: Translate,
  lang: string,
  field: SerializedField | undefined,
  stored: unknown,
  mine: unknown,
  context: ValueContext = {},
): ConflictValuePair {
  if (isLinkOf(field, stored) && isLinkOf(field, mine)) return linkPair(t, context, stored, mine)
  if (
    (isSeoOf(field, context, stored) && (isSeoOf(field, context, mine) || !mine)) ||
    (!stored && isSeoOf(field, context, mine))
  ) {
    return seoPair(t, context, isRecord(stored) ? stored : {}, isRecord(mine) ? mine : {})
  }
  const plain: ConflictValuePair = {
    stored: conflictValueText(t, lang, field, stored, context),
    mine: conflictValueText(t, lang, field, mine, context),
    difference: null,
    items: [],
  }
  if (
    (field?.type === 'media' || field?.type === 'relation') &&
    !Array.isArray(stored) &&
    !Array.isArray(mine) &&
    plain.stored === plain.mine &&
    !valuesEqual(stored, mine)
  ) {
    return {
      ...plain,
      difference: differs(t, [t(field.type === 'media' ? 'editor.conflictFile' : 'editor.conflictRecord')]),
    }
  }
  const storedText = textOf(field, stored)
  const mineText = textOf(field, mine)
  if (storedText !== null && mineText !== null) {
    if (storedText.length <= MAX_TEXT && mineText.length <= MAX_TEXT) return plain
    const [own, other] = partingTexts(storedText, mineText)
    return { stored: own, mine: other, difference: null, items: [] }
  }
  if (Array.isArray(stored) && Array.isArray(mine) && field?.type !== 'choice') {
    const total = Math.max(stored.length, mine.length)
    const n = differingEntries(field, stored, mine)
    const counted = field?.type === 'repeater' ? 'editor.conflictDiffersRows' : 'editor.conflictDiffersEntries'
    return {
      ...plain,
      difference: t(pluralRule(lang, total) === 'one' ? `${counted}_one` : counted, { n, total }),
      items: differingItems(t, lang, field, stored, mine, context),
    }
  }
  if (isRecord(stored) && isRecord(mine) && field?.type !== 'dateRange') {
    return {
      ...plain,
      difference: t('editor.conflictDiffersParts', {
        parts: differingKeys(stored, mine).map(humanizeFieldName).join(', '),
      }),
    }
  }
  return plain
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
