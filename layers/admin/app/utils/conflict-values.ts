import type { Localized, SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { richtextWords } from './block-tree'
import { asFieldDef, valuesEqual } from './edit-form'
import { fieldContentEqual } from './field-content'
import { humanizeFieldName } from './humanize'
import { resolveLocalized } from './localized'
import { subFieldsOf } from './sub-fields'
import { pluralRule } from './validation-text'
import { dateRangeDisplay, dateRangeMode, isDateRange } from './kestrel/date-range-value'
import { isEmptyValue } from './kestrel/empty-value'
import { datetimePrecision, isDatetimeField } from './kestrel/datetime-value'
import { formatFieldDate, formatFieldTime } from '#kestrel-core/app/utils/field-date'

const MAX_TEXT = 160
const LEAD = 60

interface Choice { value: string, label: Localized }

function isChoice(value: unknown): value is Choice {
  return typeof value === 'object' && value !== null && 'value' in value && 'label' in value && typeof value.value === 'string'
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

/**
 * A short, readable rendering of a field value for the person who decides between two versions of it: text without
 * markup, choices by their label, yes or no, and a count for lists. Values of other shapes are described, not dumped.
 */
export function conflictValueText(t: Translate, lang: string, field: SerializedField | undefined, value: unknown): string {
  if (value === null || value === undefined || value === '') return t('editor.conflictValueEmpty')
  const rangeMode = field?.type === 'dateRange' ? dateRangeMode(asFieldDef(field)) : undefined
  if (rangeMode !== undefined && isDateRange(value, rangeMode)) {
    return dateRangeDisplay(value, lang, rangeMode) || t('editor.conflictValueEmpty')
  }
  if (field !== undefined && isDatetimeField(asFieldDef(field)) && typeof value === 'number' && Number.isFinite(value)) {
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
    if (field?.type === 'choice' && value.every((entry) => typeof entry === 'string')) return shortened(value.map((entry) => choiceLabel(field, entry, lang)).join(', '))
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

function itemText(t: Translate, lang: string, field: SerializedField | undefined, value: unknown): string {
  if (value === undefined) return t('editor.conflictItemMissing')
  const fields = subFieldsOf(field)
  if (!isRecord(value) || !Object.keys(fields).length) return conflictValueText(t, lang, undefined, value)
  const names = Object.keys(fields).filter((name) => value[name] !== undefined)
  return shortened(names.map((name) => `${resolveLocalized(fields[name]?.label, lang) ?? humanizeFieldName(name)}: ${conflictValueText(t, lang, fields[name], value[name])}`).join('; '))
}

function sameEntry(field: SerializedField | undefined, stored: unknown[], mine: unknown[], at: number): boolean {
  if (at >= stored.length || at >= mine.length) return false
  if (field?.type !== 'repeater') return valuesEqual(stored[at], mine[at])
  return fieldContentEqual(() => ({ fields: { rows: field }, blocksField: '', blockFields: {} }))('rows', [stored[at]], [mine[at]])
}

function differingItems(t: Translate, lang: string, field: SerializedField | undefined, stored: unknown[], mine: unknown[]): ConflictItemPair[] {
  const items: ConflictItemPair[] = []
  for (let i = 0; i < Math.max(stored.length, mine.length) && items.length < MAX_ITEMS; i++) {
    if (sameEntry(field, stored, mine, i)) continue
    items.push({ label: t(field?.type === 'repeater' ? 'editor.conflictRow' : 'editor.conflictItem', { n: i + 1 }), stored: itemText(t, lang, field, stored[i]), mine: itemText(t, lang, field, mine[i]) })
  }
  return items
}

function textOf(field: SerializedField | undefined, value: unknown): string | null {
  if (typeof value !== 'string' || field?.type === 'choice') return null
  return field?.type === 'richtext' ? richtextWords(value) : value
}

function windowAt(text: string, start: number): string {
  const end = start + MAX_TEXT - 2
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`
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
export function conflictValuePair(t: Translate, lang: string, field: SerializedField | undefined, stored: unknown, mine: unknown): ConflictValuePair {
  const plain: ConflictValuePair = { stored: conflictValueText(t, lang, field, stored), mine: conflictValueText(t, lang, field, mine), difference: null, items: [] }
  const storedText = textOf(field, stored)
  const mineText = textOf(field, mine)
  if (storedText !== null && mineText !== null) {
    if (storedText.length <= MAX_TEXT && mineText.length <= MAX_TEXT) return plain
    let at = 0
    while (at < storedText.length && storedText[at] === mineText[at]) at++
    const start = Math.max(0, at - LEAD)
    return { stored: windowAt(storedText, start), mine: windowAt(mineText, start), difference: null, items: [] }
  }
  if (Array.isArray(stored) && Array.isArray(mine) && field?.type !== 'choice') {
    const total = Math.max(stored.length, mine.length)
    const n = differingEntries(field, stored, mine)
    const counted = field?.type === 'repeater' ? 'editor.conflictDiffersRows' : 'editor.conflictDiffersEntries'
    return { ...plain, difference: t(pluralRule(lang, total) === 'one' ? `${counted}_one` : counted, { n, total }), items: differingItems(t, lang, field, stored, mine) }
  }
  if (isRecord(stored) && isRecord(mine) && field?.type !== 'dateRange') {
    const differing = [...new Set([...Object.keys(stored), ...Object.keys(mine)])].filter((key) => !valuesEqual(stored[key], mine[key]))
    const filled = differing.filter((key) => !isEmptyValue(stored[key]) || !isEmptyValue(mine[key]))
    const parts = filled.length ? filled : differing
    return { ...plain, difference: t('editor.conflictDiffersParts', { parts: parts.map(humanizeFieldName).join(', ') }) }
  }
  return plain
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}
