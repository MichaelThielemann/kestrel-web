import type { Localized, SerializedField } from '#kestrel-admin/types/kestrel'
import type { Translate } from '../actions/types'
import { resolveLocalized } from './localized'
import { pluralRule } from './validation-text'

const MAX_TEXT = 160

interface Choice { value: string, label: Localized }

function isChoice(value: unknown): value is Choice {
  return typeof value === 'object' && value !== null && 'value' in value && 'label' in value && typeof value.value === 'string'
}

function plainText(html: string): string {
  return html.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim()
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
  if (typeof value === 'boolean') return t(value ? 'field.boolean.yes' : 'field.boolean.no')
  if (typeof value === 'number') return String(value)
  if (typeof value === 'string') {
    if (field?.type === 'choice') return choiceLabel(field, value, lang)
    const text = field?.type === 'richtext' ? plainText(value) : value
    return text === '' ? t('editor.conflictValueEmpty') : shortened(text)
  }
  if (Array.isArray(value)) {
    if (value.length === 0) return t('editor.conflictValueEmpty')
    if (field?.type === 'choice' && value.every((entry) => typeof entry === 'string')) return shortened(value.map((entry) => choiceLabel(field, entry, lang)).join(', '))
    return t(pluralRule(lang, value.length) === 'one' ? 'editor.conflictValueEntries_one' : 'editor.conflictValueEntries', { n: value.length })
  }
  return t('editor.conflictValueOther')
}
